import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Toggle } from '../Toggle'

describe('Toggle', () => {
  it('exposes its state as aria-pressed', () => {
    render(<Toggle pressed>Eighths</Toggle>)
    expect(screen.getByRole('button', { name: 'Eighths', pressed: true })).toBeTruthy()
  })

  it('reports the opposite state when clicked', async () => {
    const onPressedChange = vi.fn()
    render(
      <Toggle pressed={false} onPressedChange={onPressedChange}>
        Eighths
      </Toggle>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Eighths', pressed: false }))
    expect(onPressedChange).toHaveBeenCalledWith(true)
  })
})
