import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from './alert-dialog'
import { Button } from './button'
import { Switch } from './switch'

// The components are shadcn/ui's own; these check that they run in this app and its test setup.
describe('shadcn/ui components', () => {
  it('opens an alert dialog from its trigger and closes it on cancel', async () => {
    const onDelete = vi.fn()
    render(
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="destructive" />}>Delete</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the exercise?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete}>Delete it</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    )
    expect(screen.queryByRole('alertdialog')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('alertdialog', { name: 'Delete the exercise?' })).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Delete it' }))
    expect(onDelete).toHaveBeenCalledOnce()

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('toggles a switch', async () => {
    const onCheckedChange = vi.fn()
    render(<Switch aria-label="Count-in" onCheckedChange={onCheckedChange} />)
    await userEvent.click(screen.getByRole('switch', { name: 'Count-in' }))
    expect(onCheckedChange.mock.calls[0][0]).toBe(true)
  })
})
