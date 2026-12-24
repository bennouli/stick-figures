import { cn } from 'cn'
import { ChevronRightIcon, SlidersHorizontalIcon, VolumeXIcon } from 'lucide-react'
import { type ReactNode, useId, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import type { Exercise } from '@/exercise/model'
import { SoundsDialog } from '@/sounds/SoundsDialog'
import { useChosenSoundSet } from '@/sounds/store/chosen'
import { type DrumSwitch, nameOf, switchesFor } from './drumSwitches'
import { changePlaybackSettings, usePlaybackSettings } from './settings'
import { timeline } from './timeline'

interface Props {
  /** The exercise that is on the screen: only its drums can be muted here. */
  exercise: Exercise
  /** The size of the button. */
  className?: string
}

/**
 * The button beside Play that opens the settings of playback (rule P11). It shows when drums of this exercise are muted,
 * so that nobody wonders where they are. The settings are stored as they are changed, and playback follows them itself.
 */
export function PlaybackSettingsPopover({ exercise, className }: Props) {
  const { muted } = usePlaybackSettings()
  const drums = useMemo(() => switchesFor(timeline(exercise).drums), [exercise])
  const isMuted = drums.some((drum) => muted.includes(drum))
  const [open, setOpen] = useState(false)
  const [soundsOpen, setSoundsOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const label = isMuted ? 'Playback settings, some drums are muted' : 'Playback settings'

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger ref={button} render={<Button variant="secondary" size="icon" aria-label={label} title={label} className={cn('relative', className)} />}>
          <SlidersHorizontalIcon aria-hidden className="size-5" />
          {isMuted && (
            <span aria-hidden className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-fg text-bg">
              <VolumeXIcon className="size-3.5" />
            </span>
          )}
        </PopoverTrigger>
        {/* On a low screen it scrolls inside. */}
        <PopoverContent aria-label="Playback settings" align="start" className="w-72 gap-0 overflow-y-auto px-3 py-1" style={{ maxHeight: 'var(--available-height)', maxWidth: 'var(--available-width)' }}>
          <Settings
            drums={drums}
            isMuted={isMuted}
            onSounds={() => {
              setOpen(false)
              setSoundsOpen(true)
            }}
          />
        </PopoverContent>
      </Popover>
      {/* Beside the popover and not in it, which closes when something outside it is pressed. */}
      <SoundsDialog open={soundsOpen} onOpenChange={setSoundsOpen} finalFocus={button} />
    </>
  )
}

function Settings({ drums, isMuted, onSounds }: { drums: DrumSwitch[]; isMuted: boolean; onSounds: () => void }) {
  const { countIn, loop, muted, volume } = usePlaybackSettings()
  const chosen = useChosenSoundSet()
  const drumsId = useId()
  const volumeId = useId()

  const setHeard = (drum: DrumSwitch, isHeard: boolean) => changePlaybackSettings({ muted: isHeard ? muted.filter((each) => each !== drum) : [...muted, drum] })

  return (
    <>
      <SwitchRow checked={countIn} onChange={(countIn) => changePlaybackSettings({ countIn })}>
        Count-in
      </SwitchRow>
      <SwitchRow checked={loop} onChange={(loop) => changePlaybackSettings({ loop })}>
        Loop
      </SwitchRow>

      {drums.length > 0 && (
        <div role="group" aria-labelledby={drumsId} className="border-t">
          <div className="flex min-h-11 items-center justify-between">
            <span id={drumsId} className="text-fg-muted">
              Drums
            </span>
            {/* It stays when there is nothing to turn on, and can keep the focus: nothing moves, and a key that follows does not go to the page. */}
            <Button variant="ghost" className="-mr-2.5 min-h-11 aria-disabled:opacity-50" disabled={!isMuted} focusableWhenDisabled onClick={() => changePlaybackSettings({ muted: [] })}>
              Turn all on
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-x-6">
            {drums.map((drum) => (
              <SwitchRow key={drum} checked={!muted.includes(drum)} onChange={(isHeard) => setHeard(drum, isHeard)}>
                {nameOf(drum)}
              </SwitchRow>
            ))}
          </div>
        </div>
      )}

      <div className="flex min-h-11 items-center gap-4 border-t">
        <span id={volumeId} className="shrink-0 font-medium">
          Drum volume
        </span>
        <Slider aria-labelledby={volumeId} value={[Math.round(volume * 100)]} step={5} onValueChange={(value) => changePlaybackSettings({ volume: [value].flat()[0] / 100 })} />
      </div>
      <Button variant="ghost" className="-mx-3 min-h-11 justify-start rounded-none border-0 border-t border-border px-3" onClick={onSounds}>
        Sounds
        <span className="ml-auto truncate font-normal text-fg-muted">{chosen?.name}</span>
        <ChevronRightIcon aria-hidden className="text-fg-muted" />
      </Button>
    </>
  )
}

/** A switch with its name before it. The whole row can be pressed. */
function SwitchRow({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <Label className="min-h-11 cursor-pointer justify-between">
      {children}
      <Switch checked={checked} onCheckedChange={onChange} />
    </Label>
  )
}
