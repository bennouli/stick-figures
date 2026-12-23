import { FieldError } from '@/components/ui/field'
import { removeFromDevice } from './account'
import { LosingButton } from './LosingButton'
import { type NotRemoved, notRemoved, removeWarning } from './texts'
import { useRequest } from './useRequest'

/** Removes the data of an account whose session has ended from the device, without the server (rule P5). `neverSent` is how many changes would be lost. */
export function RemoveFromDevice({ neverSent }: { neverSent: number }) {
  const { busy, why, made } = useRequest<NotRemoved>()
  return (
    <div className="flex flex-col gap-2">
      <LosingButton neverSent={neverSent} warning={removeWarning} anyway="Remove anyway" disabled={busy} onPress={(told) => made(removeFromDevice(told))}>
        Remove from this device
      </LosingButton>
      <FieldError>{why && notRemoved(why)}</FieldError>
    </div>
  )
}
