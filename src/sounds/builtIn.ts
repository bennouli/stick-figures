import type { LibraryFile } from './archive/files'
import { readZip } from './archive/zip'
import file from './files/big-rusty-drums.zip?url'
import type { SoundSet, SoundSource } from './model'

/** The built-in sound set as a list shows it, known before its file is read. */
export const BUILT_IN = { id: 'built-in', name: 'Big Rusty Drums' } satisfies Partial<SoundSet>

/**
 * Opens the sound set that comes with the app (rule S6): one zip that scripts/sounds/build.py made, with the samples,
 * their description in the shape of a `SoundSet`, and the licence. The service worker keeps it for use without a network.
 * Fails when the file cannot be had.
 */
export async function openBuiltIn(): Promise<SoundSource> {
  const answer = await fetch(file)
  if (!answer.ok) throw new Error(`The built-in sounds could not be loaded: ${answer.status}`)
  const files = new Map((await readZip(await answer.blob())).map((each): [string, LibraryFile] => [each.name, each]))

  const read = (name: string) => {
    const found = files.get(name)
    if (!found) throw new Error(`The built-in sounds have no ${name}`)
    return found.read()
  }
  const text = async (name: string) => new TextDecoder().decode(await read(name))
  const [description, licence] = await Promise.all([text('sound-set.json'), text('LICENCE.txt')])

  return {
    set: { ...(JSON.parse(description) as SoundSet), licence },
    sample: async (key) => ({ kind: 'encoded', bytes: await read(key) }),
  }
}
