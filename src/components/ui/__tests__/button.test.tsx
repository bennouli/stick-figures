import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Button } from '../button'

describe('Button', () => {
  it('puts adjacent pieces of text into one label', () => {
    render(<Button>{75} %</Button>)
    const button = screen.getByRole('button', { name: '75 %' })
    expect(button.children).toHaveLength(1)
    expect(button.firstElementChild?.textContent).toBe('75 %')
  })

  it('leaves elements such as icons outside the label', () => {
    render(
      <Button>
        <svg aria-hidden />
        Hide list
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Hide list' })
    expect([...button.children].map((child) => child.tagName.toLowerCase())).toEqual(['svg', 'span'])
  })
})
