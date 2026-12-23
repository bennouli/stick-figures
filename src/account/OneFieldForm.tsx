import { type ComponentProps, type ReactNode, type SubmitEvent, useId } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { WHY, type Why } from './texts'

/** The refusals that are about what the user entered. Any other says nothing about it (rule P6). */
const ABOUT_THE_FIELD: ReadonlySet<Why | undefined> = new Set<Why>(['invalid-address', 'wrong-code', 'void-code'])

interface FormProps extends Pick<ComponentProps<typeof Input>, 'value' | 'type' | 'inputMode' | 'autoComplete' | 'autoFocus' | 'ref'> {
  label: string
  onType: (text: string) => void
  /** Why the last request brought nothing, if it did. */
  why: Why | undefined
  /** What the button says that sends the form. */
  send: string
  /** Sending the form deletes something. */
  destructive?: boolean
  /** Whether the form can be sent as it is. */
  ready: boolean
  onSend: () => void
  /** What stands beside the button that sends the form. */
  children?: ReactNode
}

/** One field, what went wrong with it last, and the button that sends it: an address and a code are asked for like this. */
export function OneFieldForm({ label, onType, why, send, destructive, ready, onSend, children, ...input }: FormProps) {
  const id = useId()
  const submit = (event: SubmitEvent) => {
    event.preventDefault()
    if (ready) onSend()
  }
  return (
    // The server says whether an address is one: the browser's own words for it would be others.
    <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
      <Field>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Input id={id} className="h-11 px-3 md:text-base" aria-invalid={ABOUT_THE_FIELD.has(why)} aria-describedby={why && `${id}-why`} onChange={(event) => onType(event.target.value)} {...input} />
        <FieldError id={`${id}-why`}>{why && WHY[why]}</FieldError>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={destructive ? 'destructive' : 'default'} className="min-h-11 px-4" disabled={!ready}>
          {send}
        </Button>
        {children}
      </div>
    </form>
  )
}
