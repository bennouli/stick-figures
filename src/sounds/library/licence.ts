import { type LibraryFile, UnusableFile } from '../archive/files'
import { directoryOf, fileNameOf } from '../archive/folder'
import { textOf } from '../archive/text'

/** The longest licence, in bytes or letters. It is stored with the set. */
export const LONGEST_LICENCE = 100_000

/** The licence's text, from the file that is nearest above a program or a sample. */
export async function licenceIn(files: LibraryFile[], program: LibraryFile): Promise<{ licence?: string }> {
  const nearest = files
    .filter(({ name, size }) => /^(licen[cs]e|copying)([-. ].*)?$/i.test(fileNameOf(name)) && !/\.(pdf|html?|rtf|docx?)$/i.test(name) && size <= LONGEST_LICENCE)
    .filter(({ name }) => directoryOf(name) === '' || program.name.startsWith(`${directoryOf(name)}/`))
    .sort((a, b) => directoryOf(b.name).length - directoryOf(a.name).length)[0]
  if (!nearest) return {}
  try {
    return { licence: textOf(await nearest.read()).trim() }
  } catch (reason) {
    if (reason instanceof UnusableFile) return {}
    throw reason
  }
}
