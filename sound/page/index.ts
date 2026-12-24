import { defaultExercises } from '@/exercise/defaults'
import { importLibrary, LIBRARIES } from './libraries'
import * as measuring from './measuring'
import * as playing from './playing'
import * as sets from './sets'

/** What the tests use in the page: they pass functions to it, which find the app's modules here. */
const tools = { ...playing, ...measuring, ...sets, importLibrary, LIBRARIES, defaultExercises }

declare global {
  interface Window {
    tools: typeof tools
  }
}

window.tools = tools
