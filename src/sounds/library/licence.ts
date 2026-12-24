import { type LibraryFile, UnusableFile } from '../archive/files'
import { directoryOf, fileNameOf } from './sfzText'

const MOST_LICENCE_BYTES = 100_000

/** The licence's text, from the file that is nearest above a program or a sample. */
export async function licenceIn(files: LibraryFile[], program: LibraryFile): Promise<{ licence?: string }> {
  const nearest = files
    .filter(({ name, size }) => /^(licen[cs]e|copying)([-. ].*)?$/i.test(fileNameOf(name)) && !/\.(pdf|html?|rtf|docx?)$/i.test(name) && size <= MOST_LICENCE_BYTES)
    .filter(({ name }) => directoryOf(name) === '' || program.name.startsWith(`${directoryOf(name)}/`))
    .sort((a, b) => directoryOf(b.name).length - directoryOf(a.name).length)[0]
  if (!nearest) return {}
  try {
    return { licence: new TextDecoder().decode(await nearest.read()).trim() }
  } catch (reason) {
    if (reason instanceof UnusableFile) return {}
    throw reason
  }
}
