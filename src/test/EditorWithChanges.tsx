import { useConfirmLeave } from '../lib/useConfirmLeave'

/** Stands in for the sheet editor, which needs alphaTab: an editor that always has unsaved changes, and asks before it is left. */
export default function EditorWithChanges() {
  const leaving = useConfirmLeave(true)
  return <p>{leaving.asking ? 'Leave without saving?' : 'The editor, with unsaved changes'}</p>
}
