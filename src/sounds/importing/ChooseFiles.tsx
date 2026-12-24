import { FileIcon, FolderIcon } from 'lucide-react'
import { type ReactNode, useRef } from 'react'
import { Button } from '@/components/ui/button'

/** Whether the browser can choose a folder. Some iPads say so and let the user choose a file, which is opened as one. */
const canChooseFolder = 'webkitdirectory' in HTMLInputElement.prototype

/** The two ways to an import (rule I1). */
export function ChooseFiles({ onChoose }: { onChoose: (files: File[]) => void }) {
  return (
    <section aria-label="Import" className="flex shrink-0 flex-col gap-3 border-t pt-4">
      <p>
        <span className="font-medium">Import a sample library: </span>
        <span className="text-fg-muted">SFZ, SF2, Hydrogen or WAV files, also in a zip. The sounds stay on this device.</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <FileButton icon={<FileIcon aria-hidden />} onChoose={onChoose}>
          Choose file
        </FileButton>
        {canChooseFolder && (
          <FileButton icon={<FolderIcon aria-hidden />} isFolder onChoose={onChoose}>
            Choose folder
          </FileButton>
        )}
      </div>
    </section>
  )
}

function FileButton({ icon, isFolder = false, onChoose, children }: { icon: ReactNode; isFolder?: boolean; onChoose: (files: File[]) => void; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button variant="outline" size="touch" className="flex-1 px-3" onClick={() => input.current?.click()}>
        {icon}
        {children}
      </Button>
      {/* Without `accept`: an iPad would grey out every file whose ending it does not know. */}
      <input
        ref={input}
        type="file"
        hidden
        aria-label={isFolder ? 'Folder' : 'File'}
        {...(isFolder && { webkitdirectory: '' })}
        onChange={({ currentTarget }) => {
          const files = [...(currentTarget.files ?? [])]
          // Otherwise choosing the same file again is no change.
          currentTarget.value = ''
          if (files.length > 0 || isFolder) onChoose(files)
        }}
      />
    </>
  )
}
