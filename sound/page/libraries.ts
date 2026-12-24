import type { Instrument } from '@/exercise/model'
import { openFiles } from '@/sounds/archive/open'
import { decode } from '@/sounds/library/decode'
import { make } from '@/sounds/library/make'
import { guess } from '@/sounds/library/match'
import { programsIn } from '@/sounds/library/readers'
import type { SampleData, SoundSource } from '@/sounds/model'
import { sf2Of } from '@/test/sf2'
import { gzipped, tarOf } from '@/test/tar'
import { zipOf } from '@/test/zip'

/**
 * A small library in each format that can be imported, made here. In all of them the kick is as loud on both sides, the
 * snare twice as loud on the left, and each sound is as loud from its beginning to its end, so its length can be measured.
 */

const LEVEL = 0.5
/** How long each sound is. */
export const SECONDS = { kick: 0.3, snare: 0.2, hihat: 0.05, hihatOpen: 0.6 }

type Encoding = 'pcm16' | 'pcm24' | 'float32'
const BYTES = { pcm16: 2, pcm24: 3, float32: 4 }

/** A WAV file, with one level for each channel. */
function wavOf(seconds: number, levels: number[], rate: number, encoding: Encoding): Uint8Array<ArrayBuffer> {
  const [size, frames] = [BYTES[encoding], Math.round(seconds * rate)]
  const dataSize = frames * levels.length * size
  const view = new DataView(new ArrayBuffer(44 + dataSize))
  const text = (at: number, letters: string) => [...letters].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, encoding === 'float32' ? 3 : 1, true)
  view.setUint16(22, levels.length, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * levels.length * size, true)
  view.setUint16(32, levels.length * size, true)
  view.setUint16(34, size * 8, true)
  text(36, 'data')
  view.setUint32(40, dataSize, true)
  for (let index = 0; index < frames * levels.length; index++) {
    const [at, level] = [44 + index * size, levels[index % levels.length]]
    if (encoding === 'float32') view.setFloat32(at, level, true)
    else if (encoding === 'pcm16') view.setInt16(at, level * 32767, true)
    else {
      const value = Math.round(level * 8388607)
      view.setUint16(at, value & 0xffff, true)
      view.setInt8(at + 2, value >> 16)
    }
  }
  return new Uint8Array(view.buffer)
}

/** Two microphones of the snare, one on each side. */
async function sfz(): Promise<File> {
  const wav = (seconds: number, level: number) => wavOf(seconds, [level], 48000, 'pcm24')
  const text = `
<control> default_path=Samples/
<global> amp_veltrack=0
<region> key=36 sample=kick.wav
<region> key=38 sample=snare_left.wav pan=-100
<region> key=38 sample=snare_right.wav pan=100 volume=-6.0206
<group> group=1 off_by=1
<region> key=42 sample=hat_closed.wav
<region> key=46 sample=hat_open.wav`
  const samples = {
    'kick.wav': wav(SECONDS.kick, LEVEL),
    'snare_left.wav': wav(SECONDS.snare, LEVEL),
    'snare_right.wav': wav(SECONDS.snare, LEVEL),
    'hat_closed.wav': wav(SECONDS.hihat, LEVEL),
    'hat_open.wav': wav(SECONDS.hihatOpen, LEVEL),
  }
  const files = Object.entries(samples).map(([name, content]) => ({ name: `Test kit/Samples/${name}`, content, deflate: true }))
  return new File([await zipOf([{ name: 'Test kit/Test kit.sfz', content: text }, ...files])], 'sfz.zip')
}

/** The snare is a stereo pair. */
async function sf2(): Promise<File> {
  const frames = (seconds: number, level: number) => Array.from({ length: Math.round(seconds * 44100) }, () => Math.round(level * 32767))
  const on = (note: number, plays: string) => ({ plays, keys: [note, note] as [number, number] })
  const bytes = sf2Of({
    info: { INAM: 'Test kit' },
    presets: [{ name: 'Test kit', bank: 128, zones: [{ plays: 'Drums' }] }],
    instruments: [{ name: 'Drums', zones: [on(36, 'Kick'), on(38, 'Snare_L'), on(38, 'Snare_R'), on(42, 'Closed Hat'), on(46, 'Open Hat')] }],
    samples: [
      { name: 'Kick', frames: frames(SECONDS.kick, LEVEL), rootKey: 36 },
      { name: 'Snare_L', frames: frames(SECONDS.snare, LEVEL), rootKey: 38, type: 4, link: 'Snare_R' },
      { name: 'Snare_R', frames: frames(SECONDS.snare, LEVEL / 2), rootKey: 38, type: 2, link: 'Snare_L' },
      { name: 'Closed Hat', frames: frames(SECONDS.hihat, LEVEL), rootKey: 42 },
      { name: 'Open Hat', frames: frames(SECONDS.hihatOpen, LEVEL), rootKey: 46 },
    ],
  })
  return new File([bytes], 'test.sf2')
}

/** The snare is a stereo file, and has a layer for soft strokes. */
async function hydrogen(): Promise<File> {
  const layer = (file: string, min: number, max: number) => `<layer><filename>${file}</filename><min>${min}</min><max>${max}</max><gain>1</gain><pitch>0</pitch></layer>`
  const instrument = (id: number, name: string, layers: string) =>
    `<instrument><id>${id}</id><name>${name}</name><volume>1</volume><gain>1</gain><instrumentComponent><component_id>0</component_id><gain>1</gain>${layers}</instrumentComponent></instrument>`
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<drumkit_info xmlns="http://www.hydrogen-music.org/drumkit"><name>Test kit</name><license>CC0</license><instrumentList>
${instrument(0, 'Kick', layer('kick.wav', 0, 1))}${instrument(1, 'Snare', layer('soft.wav', 0, 0.5) + layer('snare.wav', 0.5, 1))}
${instrument(2, 'Closed HH', layer('closed.wav', 0, 1))}${instrument(3, 'Open HH', layer('open.wav', 0, 1))}
</instrumentList></drumkit_info>`
  const wav = (seconds: number, ...levels: number[]) => wavOf(seconds, levels, 44100, 'pcm16')
  const samples = {
    'kick.wav': wav(SECONDS.kick, LEVEL),
    'soft.wav': wav(SECONDS.snare, LEVEL / 4, LEVEL / 8),
    'snare.wav': wav(SECONDS.snare, LEVEL, LEVEL / 2),
    'closed.wav': wav(SECONDS.hihat, LEVEL),
    'open.wav': wav(SECONDS.hihatOpen, LEVEL),
  }
  const files = Object.entries(samples).map(([name, content]) => ({ name: `Test kit/${name}`, content }))
  return new File([await gzipped(tarOf([{ name: 'Test kit/drumkit.xml', content: xml }, ...files]))], 'test.h2drumkit')
}

/** Plain sound files, one of which is none. */
async function wav(): Promise<File> {
  const wav = (seconds: number, ...levels: number[]) => wavOf(seconds, levels, 48000, 'float32')
  const samples = {
    'Kick.wav': wav(SECONDS.kick, LEVEL),
    'Snare.wav': wav(SECONDS.snare, LEVEL, LEVEL / 2),
    'Hat closed.wav': wav(SECONDS.hihat, LEVEL),
    'Hat open.wav': wav(SECONDS.hihatOpen, LEVEL),
    'Crash.wav': 'This is no sound.',
  }
  return new File([await zipOf(Object.entries(samples).map(([name, content]) => ({ name: `Test kit/${name}`, content })))], 'wav.zip')
}

export const LIBRARIES = { sfz, sf2, hydrogen, wav }

export interface Imported {
  source: SoundSource
  /** Which drums were found in it. */
  found: Instrument[]
  /** What the browser could not decode. */
  unreadable: string[]
}

/** Imports a library as the Sounds dialog does it, with the matches that were guessed, but for the database at the end. */
export async function importLibrary(format: keyof typeof LIBRARIES): Promise<Imported> {
  const { files } = await openFiles([await LIBRARIES[format]()])
  const [program] = await programsIn(files)
  const library = await program.read()
  const { mapping } = guess(library)
  const kept = new Map<string, SampleData>()
  const { set, unreadable } = await make(library, mapping, { decode, keep: async (key, data) => void kept.set(key, data) })
  return { source: { set: { ...set, id: format }, sample: async (key) => kept.get(key)! }, found: Object.keys(mapping) as Instrument[], unreadable }
}
