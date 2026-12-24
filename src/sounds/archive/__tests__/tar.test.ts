import { describe, expect, test } from 'vitest'
import { gzipped, paxRecord, type TarFile, tarOf } from '@/test/tar'
import { refusal, zipOf } from '@/test/zip'
import { openChosen } from '../open'
import { isTar, readTar, ungzipped } from '../tar'

const read = (...files: TarFile[]) => readTar(tarOf(files))
const textIn = async (file: { read(): Promise<ArrayBuffer> }) => new TextDecoder().decode(await file.read())

test('gives the files in it, and reads them also in part', async () => {
  const files = await read({ name: 'Kit/', kind: '5' }, { name: 'Kit/drumkit.xml', content: '<drumkit_info/>' }, { name: 'Kit/kick.wav', content: 'boom' })
  expect(files.map(({ name, size }) => [name, size])).toEqual([['Kit/drumkit.xml', 15], ['Kit/kick.wav', 4]])
  expect(await textIn(files[1])).toBe('boom')
  expect(new TextDecoder().decode(await files[0].slice!(1, 8))).toBe('drumkit')
})

test('knows names that are too long for the header, in all three ways they are written', async () => {
  const long = `${'folder/'.repeat(30)}Schläge.wav`
  const files = await read(
    { name: 'kick.wav', prefix: 'Kit/Samples' },
    { name: '././@LongLink', kind: 'L', content: `${long}\0` },
    { name: 'cut off' },
    { name: 'PaxHeaders/x', kind: 'x', content: paxRecord('mtime', '1.5') + paxRecord('path', long) },
    { name: 'cut off' },
    // What was said of one file does not hold for the next.
    { name: 'snare.wav' },
  )
  expect(files.map(({ name }) => name)).toEqual(['Kit/Samples/kick.wav', long, long, 'snare.wav'])
})

describe('refuses what is not safe or not honest (rule I4)', () => {
  const NOT_SAFE = 'The library has a file with a name that is not safe.'
  const BROKEN = 'The file is broken, or a part of it is missing.'
  test.each<[string, string, TarFile[]]>([
    ['a name that goes up', NOT_SAFE, [{ name: '../../kick.wav' }]],
    ['a name from the top of the disk', NOT_SAFE, [{ name: '/etc/passwd' }]],
    ['a folder that goes up', NOT_SAFE, [{ name: 'Kit/../..', kind: '5' }]],
    ['a long name that goes up', NOT_SAFE, [{ name: 'x', kind: 'x', content: paxRecord('path', '../kick.wav') }, { name: 'kick.wav' }]],
    ['a link', 'The file has links to other files in it, which are not followed here.', [{ name: 'kick.wav', kind: '2' }]],
    ['a hard link', 'The file has links to other files in it, which are not followed here.', [{ name: 'kick.wav', kind: '1' }]],
    ['a device', BROKEN, [{ name: 'kick.wav', kind: '3' }]],
    ['a size beyond the end', BROKEN, [{ name: 'kick.wav', says: { size: '00000100000\0' } }]],
    ['a size beyond the end in the list of records', BROKEN, [{ name: 'x', kind: 'x', content: paxRecord('size', '99999999') }, { name: 'kick.wav' }]],
    ['a size that is no number', BROKEN, [{ name: 'kick.wav', says: { size: '-0000000001\0' } }]],
    ['a size as huge ones are written', BROKEN, [{ name: 'kick.wav', says: { size: '\x7f0000000001' } }]],
    ['a wrong checksum', BROKEN, [{ name: 'kick.wav' }, { name: 'snare.wav', says: { checksum: 1 } }]],
    ['a list of records that is broken', BROKEN, [{ name: 'x', kind: 'x', content: '0 path=kick.wav\n' }, { name: 'kick.wav' }]],
    ['a name of a megabyte', BROKEN, [{ name: 'x', kind: 'L', content: 'x'.repeat(1_000_000) }]],
  ])('%s', async (_, sentence, files) => {
    expect(await refusal(read(...files))).toBe(sentence)
  })

  test('more than 20,000 files, also when most only speak of the next one', async () => {
    const [header] = [new Uint8Array(await tarOf([{ name: 'x', kind: 'g' }], { end: false }).arrayBuffer())]
    const many = new Blob(new Array<Uint8Array<ArrayBuffer>>(20_001).fill(header))
    expect(await refusal(readTar(many))).toBe('The library has more than 20,000 files.')
  }, 20_000)

  test('a tar that ends within a file or a header', async () => {
    const whole = tarOf([{ name: 'kick.wav', content: 'x'.repeat(600) }], { end: false })
    expect(await refusal(readTar(whole.slice(0, 900)))).toBe(BROKEN)
    expect(await refusal(readTar(whole.slice(0, 300)))).toBe(BROKEN)
    // Without the empty blocks at its end it is whole.
    expect(await readTar(whole)).toHaveLength(1)
  })

  test('gzip that is cut off or wrong', async () => {
    const packed = await gzipped(tarOf([{ name: 'kick.wav', content: 'boom' }]))
    expect(await refusal(ungzipped(packed.slice(0, packed.size - 20)))).toBe(BROKEN)
    expect(await refusal(ungzipped(new Blob([new Uint8Array([0x1f, 0x8b, 8, 0, 1, 2, 3])])))).toBe(BROKEN)
  })
})

describe('what was chosen is told by its content and not by its name (rule I1)', () => {
  const kit = tarOf([{ name: 'Kit/kick.wav', content: 'boom' }])
  const names = async (file: File) => (await openChosen([file])).files.map(({ name }) => name)

  test('a tar, packed or not, and a zip', async () => {
    expect(await names(new File([await gzipped(kit)], 'kit.bin'))).toEqual(['Kit/kick.wav'])
    expect(await names(new File([kit], 'kit'))).toEqual(['Kit/kick.wav'])
    expect(await names(new File([await zipOf([{ name: 'kick.wav', content: 'boom' }])], 'kit.h2drumkit'))).toEqual(['kick.wav'])
  })

  test('any other file is the one file there is', async () => {
    expect(await names(new File(['RIFF'], 'kit.sf2'))).toEqual(['kit.sf2'])
    expect(isTar(new Uint8Array(512))).toBe(false)
    expect(isTar(new Uint8Array(512).fill(65))).toBe(false)
  })

  test('its name is that of the folder or of the file without its ending', async () => {
    const inFolder = Object.defineProperty(new File(['boom'], 'kick.wav'), 'webkitRelativePath', { value: 'My kit/kick.wav' })
    expect(await openChosen([inFolder])).toMatchObject({ name: 'My kit', files: [{ name: 'My kit/kick.wav' }] })
    expect((await openChosen([new File([kit], 'Black Pearl 1.1.tar.gz')])).name).toBe('Black Pearl 1.1')
    expect((await openChosen([new File([kit], 'Black Pearl.h2drumkit')])).name).toBe('Black Pearl')
  })

  test('an archive the browser cannot unpack is named', async () => {
    expect(await refusal(openChosen([new File(['Rar!\x1a\x07'], 'kit.zip')]))).toBe('This is a RAR file, which cannot be opened here. Unpack it and choose the folder, or pack it as a zip.')
  })
})
