import { expect, test } from 'vitest'
import { refusal, zipOf } from '@/test/zip'
import { fileOf, type LibraryFile } from '../../archive/files'
import { readZip } from '../../archive/zip'
import { bySquare, type Library, type LibrarySound, type Region } from '../library'
import { guess } from '../match'
import { programsIn } from '../readers'
import { sfz } from '../sfz'

/** The files of a library. What ends in .wav needs no content, for nothing here decodes it. */
const filesOf = (texts: Record<string, string>, ...samples: string[]): LibraryFile[] => [
  ...Object.entries(texts).map(([name, text]) => fileOf(new Blob([text]), name)),
  ...samples.map((name) => fileOf(new Blob([name]), name)),
]

/** The samples a program names, all of them at the place where it looks for them. */
const samplesIn = (text: string) => [...text.matchAll(/sample=(\S+)/g)].map(([, name]) => name).filter((name) => !name.startsWith('*'))

/** A program that is alone with its samples. */
async function read(text: string, ...samples: string[]): Promise<Library> {
  const [program] = await programsIn(filesOf({ 'kit.sfz': text }, ...new Set([...samplesIn(text), ...samples])), [sfz])
  return program.read()
}
const soundsIn = async (text: string, ...samples: string[]) => (await read(text, ...samples)).sounds
/** The only region of a program that has one. */
async function regionIn(text: string): Promise<Region> {
  const sounds = await soundsIn(text)
  expect(sounds).toHaveLength(1)
  expect(sounds[0].regions).toHaveLength(1)
  return sounds[0].regions[0]
}
const regionWith = (opcodes: string) => regionIn(`<region> key=38 sample=snare.wav ${opcodes}`)
const onNote = (sounds: LibrarySound[], note: number) => sounds.filter((sound) => sound.note === note)
const samplesOf = ({ regions }: LibrarySound) => regions.map(({ sample }) => sample)

test('a program in a zip gives its sounds, with the samples as they are in the library (rule I9)', async () => {
  const text = '<group> key=36\n<region> sample=Samples/kick 1.wav hivel=63\n<region> sample=Samples/kick 2.wav lovel=64\n<region> key=38 sample=Samples/snare.wav'
  const zip = await zipOf([
    { name: 'My kit/My kit.sfz', content: text, deflate: true },
    ...['kick 1', 'kick 2', 'snare'].map((name) => ({ name: `My kit/Samples/${name}.wav`, content: name })),
    { name: 'My kit/LICENSE.txt', content: 'Free for all.\n' },
  ])
  const programs = await programsIn(await readZip(zip))
  expect(programs.map(({ name }) => name)).toEqual(['My kit'])
  const library = await programs[0].read()
  expect(library).toMatchObject({ name: 'My kit', licence: 'Free for all.' })
  expect(library.sounds).toEqual([
    {
      id: '36',
      name: 'kick',
      note: 36,
      regions: [
        { sample: 'My kit/Samples/kick 1.wav', velocities: [1, 63] },
        { sample: 'My kit/Samples/kick 2.wav', velocities: [64, 127] },
      ],
    },
    { id: '38', name: 'snare', note: 38, regions: [{ sample: 'My kit/Samples/snare.wav' }] },
  ])
  const sample = await library.sample('My kit/Samples/snare.wav')
  expect(sample.kind === 'encoded' && new TextDecoder().decode(sample.bytes)).toBe('snare')
  expect(await refusal(library.sample('My kit/Samples/tom.wav'))).toBe('“My kit/Samples/tom.wav” is not in the library.')
})

test('the text is read as SFZ players do: comments, several opcodes in a line, names with spaces (rule I9)', async () => {
  const text = `// A kit
    <region>key=36 sample=kick drum#1.wav lovel=1 hivel=60 // the soft one
    <region> key=36 /* not
    <region> key=40 */ sample=kick drum#2.wav   lovel=61
    <REGION> KEY=38 Sample=snare.wav
  `
  const sounds = await soundsIn(text, 'kick drum#1.wav', 'kick drum#2.wav', 'snare.wav')
  expect(sounds.map(({ note }) => note)).toEqual([36, 38])
  expect(sounds[0].regions).toEqual([
    { sample: 'kick drum#1.wav', velocities: [1, 60] },
    { sample: 'kick drum#2.wav', velocities: [61, 127] },
  ])
})

test('regions take over what their group, master and global say, until the next one (rule I9)', async () => {
  const sounds = await soundsIn(`
    <global> volume=-1 pan=10
    <master> volume=-2
    <group> key=36
    <region> sample=a.wav
    <region> sample=b.wav volume=-3
    <group> key=38
    <region> sample=c.wav
    <master>
    <region> key=40 sample=d.wav
    <global>
    <region> key=41 sample=e.wav
    <curve> curve_index=9 v000=0 volume=-9
    <effect> volume=-9
  `)
  const said = sounds.flatMap(({ note, regions }) => regions.map(({ level, pan }) => [note, level, pan]))
  expect(said).toEqual([[36, -2, 0.1], [36, -3, 0.1], [38, -2, 0.1], [40, -1, 0.1], [41, undefined, undefined]])
})

test('includes are found from the folder of the program, and variables are filled in anywhere (rule I9)', async () => {
  const files = filesOf(
    {
      'Kit/Programs/full.sfz': '#include "../Data/keys.txt" #include "maps/kick.sfz"\n#define $SNARE 40\n#include "maps/snare.sfz"\n#include "maps/snare.sfz"',
      'Kit/Data/keys.txt': '#define $KICK 36\n#define $KICKMIC 20\n#define $SNARE 38\n#define $dir ../Samples',
      // From the folder of the program too, not from its own.
      'Kit/Programs/maps/kick.sfz': '<control> set_cc$KICKMIC=100\n<region> key=$KICK locc$KICKMIC=1 sample=$dir/kick.wav #include "maps/more.sfz"',
      'Kit/Programs/maps/more.sfz': 'pan=50',
      'Kit/Programs/maps/snare.sfz': '<region> key=$SNARE sample=$dir/snare.wav',
    },
    'Kit/Samples/kick.wav',
    'Kit/Samples/snare.wav',
  )
  const programs = await programsIn(files, [sfz])
  expect(programs.map(({ name }) => name)).toEqual(['full'])
  const { sounds } = await programs[0].read()
  expect(onNote(sounds, 36)[0].regions).toEqual([{ sample: 'Kit/Samples/kick.wav', pan: 0.5 }])
  // The variable had its new value by then.
  expect(onNote(sounds, 40)[0].regions).toHaveLength(2)
})

test('default_path is put before the names of samples as text, whichever slashes and letters they have (rule I9)', async () => {
  const text = `
    <control> default_path=..\\Samples\\Big_
    <region> key=36 sample=KICK.WAV
    <control> note_offset=2
    <region> key=36 sample=../Samples/Big_Snare.wav
  `
  const [program] = await programsIn(filesOf({ 'Kit/Programs/kit.sfz': text }, 'Kit/Samples/Big_kick.wav', 'Kit/Samples/Big_Snare.wav'), [sfz])
  const { sounds } = await program.read()
  expect(sounds.map((sound) => [sound.note, ...samplesOf(sound)])).toEqual([[36, 'Kit/Samples/Big_kick.wav'], [38, 'Kit/Samples/Big_Snare.wav']])
})

test('nothing outside of the library is read, and nothing without end (rule I4)', async () => {
  const problem = async (texts: Record<string, string>) => refusal(programsIn(filesOf({ 'Kit/kit.sfz': '#include "a.txt" <region> key=36 sample=kick.wav', ...texts }, 'Kit/kick.wav'), [sfz]))
  expect(await problem({ 'Kit/a.txt': '#include "../../keys.txt"' })).toBe('“Kit/kit.sfz” needs “../../keys.txt”, which is outside of what you chose. Choose the whole library.')
  expect(await problem({ 'Kit/a.txt': '#include "/etc/passwd"' })).toMatch(/outside of what you chose/)
  expect(await problem({ 'Kit/a.txt': '#include "C:\\keys.txt"' })).toMatch(/outside of what you chose/)
  expect(await problem({})).toBe('“Kit/kit.sfz” needs “Kit/a.txt”, which is not in the library.')
  for (const place of ['a', '../..']) expect((await problem({ 'Kit/a.txt': `#include "${place}/${'long/'.repeat(200_000)}b.txt"` })).length).toBeLessThan(400)
  expect(await problem({ 'Kit/a.txt': '#include "b.txt"', 'Kit/b.txt': '#include "a.txt"' })).toBe('“Kit/a.txt” includes itself.')

  const chain = Object.fromEntries(Array.from({ length: 20 }, (_, index) => [`Kit/${index}.txt`, `#include "${index + 1}.txt"`]))
  expect(await problem({ ...chain, 'Kit/a.txt': '#include "0.txt"' })).toMatch(/more than 16 deep/)
  // Nine levels of ten each would be a billion.
  const tree = Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`Kit/${index}.txt`, `#include "${index + 1}.txt"\n`.repeat(10)]))
  expect(await problem({ ...tree, 'Kit/9.txt': '', 'Kit/a.txt': '#include "0.txt"' })).toMatch(/too large, or includes too much/)
  expect(await problem({ 'Kit/a.txt': '#define $A $B\n#define $B $A\n<group> volume=$A' })).toMatch(/refer to one another without end/)
  const doubled = Array.from({ length: 15 }, (_, index) => `#define $V${index}x $V${index + 1}x$V${index + 1}x$V${index + 1}x`).join('\n')
  expect(await problem({ 'Kit/a.txt': `${doubled}\n#define $V15x 1\n<group> volume=$V0x` })).toMatch(/line that is too long/)
  // On every key, and with another pedal for each.
  const regions = Array.from({ length: 5000 }, (_, index) => `<region> sample=kick.wav lokey=${index % 60} hikey=${127 - (index % 60)} locc4=${index % 127}`).join('\n')
  expect(await problem({ 'Kit/a.txt': regions })).toMatch(/too large, or includes too much/)
})

// Without the limits the work in these is a product of two numbers that the file chooses. With them it is a few seconds at most.
const QUICK = 20_000

test('text that is no opcode counts each time it is included (rule I4)', { timeout: QUICK }, async () => {
  const twice = Array.from({ length: 300 }, () => '#include "a.txt"').join('\n')
  const refused = (text: string) => refusal(programsIn(filesOf({ 'kit.sfz': `${twice}\n<region> key=36 sample=kick.wav`, 'a.txt': text }, 'kick.wav'), [sfz]))
  expect(await refused('#define $A 1\n'.repeat(80_000))).toMatch(/includes too much/)
  expect(await refused('not an opcode at all\n'.repeat(50_000))).toMatch(/includes too much/)
  // Short in the text, and short in the end, but with much in between.
  const nested = Array.from({ length: 12 }, (_, index) => `#define $V${index}x $V${index + 1}x$V${index + 1}x`).join('\n')
  expect(await refused(`${nested}\n#define $V12x 1\n${'<group> volume=$V0x\n'.repeat(100)}`)).toMatch(/includes too much/)
})

test('programs that fail use up the work for a library too (rule I4)', { timeout: QUICK }, async () => {
  const broken = Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`${index}.sfz`, '#include "long.txt"\n#include "gone.txt"']))
  let reads = 0
  // Without the kick at the end of the list being found, for the work is used up before it.
  const files = filesOf({ ...broken, 'long.txt': '#define $A 1\n'.repeat(300_000), 'z.sfz': '<region> key=36 sample=kick.wav' }, 'kick.wav').map((file) => ({ ...file, read: () => (reads++, file.read()) }))
  expect(await refusal(programsIn(files, [sfz]))).toMatch(/“gone.txt”, which is not in the library/)
  expect(reads).toBeLessThan(50)
})

test('regions cannot take over more than there is work for (rule I4)', { timeout: QUICK }, async () => {
  const refused = (opcodes: string[], regions = 50_000) => refusal(programsIn(filesOf({ 'kit.sfz': `<global> ${opcodes.join(' ')}\n${'<region> key=36 sample=kick.wav\n'.repeat(regions)}` }, 'kick.wav'), [sfz]))
  const numbered = (count: number, name: (index: number) => string) => Array.from({ length: count }, (_, index) => `${name(index)}=1`)
  expect(await refused(numbered(1000, (index) => `volume_oncc${index}`))).toMatch(/too large/)
  expect(await refused(numbered(128, (index) => `amp_velcurve_${index}`), 90_000)).toMatch(/too large/)
  expect(await refused(numbered(3000, (index) => `made_up_${index}`), 1)).toBe('The SFZ program has more than 2,000 opcodes under one header.')
  const sounds = Array.from({ length: 128 }, (_, pedal) => `<region> sample=kick.wav lokey=0 hikey=127 locc4=${pedal} hicc4=${pedal}`)
  const keys = Array.from({ length: 128 }, (_, key) => `<region> sample=kick.wav key=${key}`)
  expect(await refusal(programsIn(filesOf({ 'kit.sfz': [...sounds, ...keys].join('\n') }, 'kick.wav'), [sfz]))).toMatch(/2,000 sounds/)
})

test('a region that is faded by many controllers looks each of them up once (rule I4)', { timeout: QUICK }, async () => {
  // Under two headers, whose opcodes have to be brought together.
  const fades = Array.from({ length: 800 }, (_, index) => `xfin_locc${200 + index}=0 xfin_hicc${200 + index}=0`).join(' ')
  const sounds = await soundsIn(`<global> ${fades}\n<master> ${fades}\n${'<region> key=38 sample=snare.wav\n'.repeat(2000)}`)
  expect(sounds[0].regions).toHaveLength(2000)
  expect(sounds[0].regions[0]).toEqual({ sample: 'snare.wav' })
})

test('velocities, controllers and curves have only the numbers there can be (rule I4)', { timeout: QUICK }, async () => {
  const beyond = Array.from({ length: 5000 }, (_, index) => `amp_velcurve_${200 + index}=1 volume_oncc${2000 + index}=1`).join(' ')
  const curves = '<curve> v000=1 v200=1\n'.repeat(200_000)
  expect(await regionIn(`<control> set_cc99999999=1\n<region> key=38 sample=snare.wav ${beyond}\n${curves}`)).toEqual({ sample: 'snare.wav' })
})

test('regions under one header share its velocity curve', async () => {
  const [sound] = await soundsIn('<global> amp_velcurve_1=0.4\n<region> key=38 sample=a.wav\n<region> key=38 sample=b.wav amp_velcurve_60=1')
  const [shared, own] = sound.regions.map(({ loudness }) => loudness!)
  expect([shared(1), shared(64)]).toEqual([0.4, expect.closeTo(0.7)])
  expect([own(1), own(60), own(90)]).toEqual([0.4, 1, 1])
})

test('a sample outside of the library is never looked for there', async () => {
  const files = filesOf({ 'kit.sfz': '<region> key=36 sample=../../kick.wav\n<region> key=38 sample=snare.wav' }, 'snare.wav')
  const library = await (await programsIn(files, [sfz]))[0].read()
  expect(samplesOf(library.sounds[0])).toEqual(['../../kick.wav'])
  expect(await refusal(library.sample('../../kick.wav'))).toMatch(/not in the library/)
})

test('a program whose sound files were not chosen with it says so', async () => {
  const files = filesOf({ 'kit.sfz': '<region> key=36 sample=../Samples/kick.wav' })
  expect(await refusal(programsIn(files, [sfz]))).toBe('The sound files of “kit.sfz” are not in what you chose. Choose the whole library, as a zip or a folder.')
  expect(await refusal(programsIn(filesOf({ 'kit.sfz': 'hello' }), [sfz]))).toBe('“kit.sfz” has no sounds.')
})

test('the likeliest program comes first, and parts of others are not offered (rule I2)', async () => {
  const kick = '<region> key=36 sample=kick.wav\n'
  const snare = '<region> key=38 sample=snare.wav\n'
  const hat = '<region> key=42 sample=hat.wav\n'
  const files = filesOf(
    {
      'basic.sfz': '#include "maps/kick.sfz"\n#include "maps/snare.sfz"',
      'full.sfz': '#include "maps/kick.sfz"\n#include "maps/snare.sfz"\n#include "maps/hat.sfz"',
      'old/basic.sfz': kick + snare,
      'just the kick.sfz': kick,
      'broken.sfz': '#include "gone.sfz"',
      '._full.sfz': kick + snare + hat,
      'maps/kick.sfz': kick,
      'maps/snare.sfz': snare,
      'maps/hat.sfz': hat,
    },
    'kick.wav', 'snare.wav', 'hat.wav', 'old/kick.wav', 'old/snare.wav',
  )
  expect((await programsIn(files, [sfz])).map(({ name }) => name)).toEqual(['full', 'basic', 'old/basic'])
})

test('notes are numbers or names, and -1 is none (rule I9)', async () => {
  const sounds = await soundsIn(`
    <region> key=c2 sample=a.wav
    <region> key=C#2 sample=b.wav
    <region> key=eb2 sample=c.wav
    <region> key=-1 sample=d.wav
    <region> lokey=c4 hikey=60 pitch_keycenter=60 sample=e.wav
  `)
  expect(sounds.map((sound) => [sound.note, ...samplesOf(sound)])).toEqual([[36, 'a.wav'], [37, 'b.wav'], [39, 'c.wav'], [60, 'e.wav']])
})

test('a sound that lies on many keys is one sound, at the pitch it was recorded with', async () => {
  const sounds = await soundsIn(`
    <region> sample=everywhere.wav
    <region> lokey=40 hikey=45 pitch_keycenter=43 sample=tom.wav
  `)
  expect(sounds.map((sound) => [sound.note, sound.regions.map(({ sample, cents }) => [sample, cents])])).toEqual([
    [0, [['everywhere.wav', -6000]]],
    [43, [['everywhere.wav', -1700], ['tom.wav', undefined]]],
    [60, [['everywhere.wav', undefined]]],
  ])
})

test('velocities, turns and chances (rule I9)', async () => {
  expect(await regionWith('lovel=20 hivel=90')).toMatchObject({ velocities: [20, 90] })
  expect(await regionWith('seq_length=4 seq_position=2')).toMatchObject({ turn: { at: 1, of: 4 } })
  expect(await regionWith('seq_length=4')).toMatchObject({ turn: { at: 0, of: 4 } })
  expect(await regionWith('lorand=0.25 hirand=0.5')).toMatchObject({ chance: { from: 0.25, below: 0.5 } })
})

test('levels in dB are added up, and an amplitude is a share of the whole (rule I9)', async () => {
  expect((await regionWith('volume=-3 group_volume=-2 master_volume=-4 global_volume=1')).level).toBe(-8)
  expect((await regionWith('amplitude=50 volume=-6')).level).toBeCloseTo(-12.02)
})

test('pan, tuning and the part of the file that is played (rule I9)', async () => {
  expect(await regionWith('pan=-50 tune=-20 transpose=1 offset=100 end=999')).toEqual({ sample: 'snare.wav', pan: -0.5, cents: 80, offset: 100, end: 1000 })
  // Twelve keys above the one it was recorded for, at half of the usual distance from key to key.
  expect((await regionWith('pitch_keycenter=26 pitch_keytrack=50')).cents).toBe(600)
})

test('how loud a velocity is, by amp_veltrack and amp_velcurve (rule I9)', async () => {
  expect(await regionWith('')).not.toHaveProperty('loudness')
  const none = await regionWith('amp_veltrack=0')
  expect([none.loudness!(1), none.loudness!(127)]).toEqual([1, 1])
  const half = await regionWith('amp_veltrack=50')
  expect(half.loudness!(64)).toBeCloseTo(1 - (1 - bySquare(64)) / 2)
  const curve = await regionWith('amp_velcurve_20=0.5 amp_velcurve_60=1')
  expect([10, 20, 40, 60, 127].map((velocity) => curve.loudness!(velocity))).toEqual([0.25, 0.5, 0.75, 1, 1])
  const turned = await regionWith('amp_veltrack=-100')
  expect(turned.loudness!(127)).toBe(0)
})

test('controller 131 is the velocity of the stroke, and changes how loud it is (rule I9)', async () => {
  // As in a public kit: the velocity takes away what a curve of its own says, and nothing at 127.
  const curve = '<curve> curve_index=9 v000=1 v064=0.5 v127=0'
  const region = await regionIn(`<region> key=38 sample=snare.wav amp_veltrack=0 volume=-3 volume_oncc131=-40 volume_curvecc131=9\n${curve}`)
  expect(region.level).toBe(-3)
  expect([64, 127].map((velocity) => region.loudness!(velocity))).toEqual([expect.closeTo(0.1), 1])
  // On top of what the velocity does anyway.
  const both = await regionWith('volume_cc131=6.0206 amplitude_oncc131=100')
  expect(both).not.toHaveProperty('level')
  expect(both.loudness!(127)).toBeCloseTo(2)
  expect(both.loudness!(63.5)).toBeCloseTo(0.25 * 2 ** 0.5 * 0.5)
  // However much it says, a level stays a number.
  expect((await regionWith('volume_oncc131=99999999')).loudness!(127)).toBeLessThan(1e8)
})

test('what cannot change from stroke to stroke is as controller 131 has it for the hardest one of the region (rule I9)', async () => {
  expect(await regionWith('hivel=100 offset=1500 offset_oncc131=-1270')).toMatchObject({ velocities: [1, 100], offset: 500 })
  expect(await regionWith('lovel=10 locc131=64 hicc131=100')).toMatchObject({ velocities: [64, 100] })
})

test('recordings are faded into one another over the velocities, at equal power unless it says otherwise (rule I9)', async () => {
  const loudnessWith = async (opcodes: string, ...velocities: number[]) => {
    const { loudness } = await regionWith(`amp_veltrack=0 ${opcodes}`)
    return velocities.map((velocity) => loudness!(velocity))
  }
  // Silent at the one end, as loud as ever at the other.
  expect(await loudnessWith('xfin_lovel=66 xfin_hivel=82', 1, 66, 74, 82, 127)).toEqual([0, 0, expect.closeTo(Math.SQRT1_2), 1, 1])
  expect(await loudnessWith('xfout_lovel=66 xfout_hivel=82', 1, 66, 74, 82, 127)).toEqual([1, 1, expect.closeTo(Math.SQRT1_2), 0, 0])
  expect(await loudnessWith('xfin_lovel=20 xfin_hivel=40 xfout_lovel=60 xfout_hivel=100 xf_velcurve=gain', 25, 50, 90)).toEqual([0.25, 1, 0.25])
  // One end alone, and both at the same place, are a step.
  expect(await loudnessWith('xfin_hivel=100', 50)).toEqual([expect.closeTo(Math.SQRT1_2)])
  expect(await loudnessWith('xfin_lovel=60', 59, 60, 61)).toEqual([0, 1, 1])
  expect(await loudnessWith('xfout_lovel=60 xfout_hivel=60', 60, 61)).toEqual([1, 0])
  expect((await regionWith('xfin_lovel=0 xfin_hivel=127')).loudness!(127)).toBe(1)
  expect(await regionWith('xf_velcurve=gain')).not.toHaveProperty('loudness')
})

test('recordings are faded by a controller and by the key as well (rule I9)', async () => {
  const sounds = await soundsIn(`
    <control> set_cc1=64
    <group> key=38
    <region> sample=low.wav xfout_locc1=32 xfout_hicc1=64
    <region> sample=mid.wav xfin_locc1=32 xfin_hicc1=64 xfout_locc1=64 xfout_hicc1=96
    <region> sample=high.wav xfin_locc1=48 xfin_hicc1=80
    <region> sample=soft.wav amp_veltrack=0 xfout_locc131=20 xfout_hicc131=100 xf_cccurve=gain
    <region> sample=key.wav xfin_lokey=c2 xfin_hikey=e2 xf_keycurve=gain
    <region> sample=above.wav xfin_lokey=d2 xfin_hikey=60
  `)
  const said = sounds[0].regions.map(({ sample, level, loudness }) => [sample, level, loudness?.(40)])
  expect(said).toEqual([['mid.wav', undefined, undefined], ['high.wav', expect.closeTo(-3.01), undefined], ['soft.wav', undefined, 0.75], ['key.wav', expect.closeTo(-6.02), undefined]])
})

test('an envelope that falls, and a loop under it (rule I9)', async () => {
  expect(await regionWith('ampeg_release=1 ampeg_hold=1 ampeg_decay=2')).not.toHaveProperty('envelope')
  const { envelope } = await regionWith('ampeg_attack=0.01 ampeg_hold=0.1 ampeg_decay=0.9 ampeg_sustain=25')
  expect(envelope).toEqual({ delay: 0, attack: 0.01, hold: 0.1, decay: 1, sustain: 0.25 })
  const loop = 'loop_mode=loop_continuous loop_start=10 loop_end=19'
  expect(await regionWith(loop)).not.toHaveProperty('loop')
  expect(await regionWith(`${loop} ampeg_decay=1 ampeg_sustain=0`)).toMatchObject({ loop: { from: 10, end: 20 } })
})

test('only what plays with the controllers as the program sets them (rule I9)', async () => {
  const sounds = await soundsIn(`
    <control> set_cc20=100 set_hdcc21=0.5
    <group> key=38
    <region> sample=near.wav locc20=1
    <region> sample=far.wav locc22=1
    <region> sample=under.wav hicc21=63
    <region> sample=over.wav locc21=64
    <region> sample=off.wav amplitude_oncc22=100
  `)
  expect(sounds.map(samplesOf)).toEqual([['near.wav', 'under.wav']])
})

test('controllers change level, pan, tuning and offset by the curve they are given (rule I9)', async () => {
  const text = `
    <control> set_cc20=127 set_cc21=63.5 set_cc22=32
    <region> key=38 sample=snare.wav amplitude_oncc20=50 volume_cc20=6 pan_oncc21=100 pan_curvecc21=1 tune_cc22=1200 tune_curvecc22=9 offset_oncc20=300
    ampeg_sustain=100 ampeg_sustain_oncc20=-100 ampeg_decayoncc20=9
    <curve> curve_index=9
    v000=-1 v064=1
  `
  const region = await regionIn(text)
  expect(region.level).toBeCloseTo(6 + 20 * Math.log10(0.5))
  // In the middle of a curve from left to right, and of one of the library's own from -1 to 1.
  expect(region).not.toHaveProperty('pan')
  expect(region).not.toHaveProperty('cents')
  expect(region).toMatchObject({ offset: 300, envelope: { sustain: 0 } })
})

test('regions that a plain stroke does not start are left out (rule I9)', async () => {
  const sounds = await soundsIn(`
    <group> key=38
    <region> sample=hit.wav trigger=attack
    <region> sample=release.wav trigger=release
    <region> sample=pedal.wav on_locc4=1 on_hicc4=127
    <region> sample=held.wav sw_down=24
  `)
  expect(sounds.map(samplesOf)).toEqual([['hit.wav']])
})

test('of the articulations that keys switch between only the usual one is kept (rule I9)', async () => {
  const regions = '<region> key=38 sw_last=24 sample=sticks.wav\n<region> key=38 sw_last=25 sample=brushes.wav'
  expect((await soundsIn(`<global> sw_default=25\n${regions}`)).map(samplesOf)).toEqual([['brushes.wav']])
  expect((await soundsIn(regions)).map(samplesOf)).toEqual([['sticks.wav']])
})

test('groups say which sounds stop which, also those of regions without a sound (rule S3)', async () => {
  const sounds = await soundsIn(`
    <region> key=42 sample=closed.wav group=1 off_by=0
    <region> key=46 sample=open.wav group=2 off_by=1
    <region> key=49 sample=crash.wav offby=3 group=0
    <region> key=50 sample=*silence group=3
    <region> key=44 sample=pedal.wav
    <region> key=44 sample=*silence group=1
    <region> key=44 sample=any.wav end=-1 group=4
  `)
  expect(sounds.map(({ note, chokeGroups, chokedBy }) => [note, chokeGroups, chokedBy])).toEqual([
    [42, [1], undefined],
    [44, [1, 4], undefined],
    [46, [2], [1]],
    [49, undefined, [3]],
  ])
})

test('a hi-hat that its pedal opens is several sounds, by the names of the samples (rule I5)', async () => {
  // Zero is open here. In other libraries it is closed.
  const library = await read(`
    <region> key=36 sample=kick.wav
    <region> key=38 sample=snare.wav
    <group> key=46
    <region> locc4=0 hicc4=40 sample=hat_open_1.wav
    <region> locc4=0 hicc4=40 sample=hat_open_2.wav seq_length=2 seq_position=2
    <region> locc4=41 hicc4=89 sample=hat_half_1.wav amplitude_oncc4=100
    <region> locc4=90 hicc4=127 sample=hat_closed_1.wav
  `)
  expect(library.sounds.map(({ id, name, note }) => [id, name, note]).slice(2)).toEqual([
    ['46:0', 'hat open', 46],
    ['46:41', 'hat half 1', 46],
    ['46:90', 'hat closed 1', 46],
  ])
  // The pedal is taken to be in the middle of the range, and not where the program has it.
  expect(library.sounds[3].regions[0].level).toBeCloseTo(20 * Math.log10(65 / 127))
  expect(guess(library).mapping).toMatchObject({ hihatOpen: '46:0', hihatHalf: '46:41', hihat: '46:90' })
})
