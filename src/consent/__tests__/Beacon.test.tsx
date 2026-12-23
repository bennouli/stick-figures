import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Beacon } from '../Beacon'

const script = () => document.querySelector<HTMLScriptElement>('script[src*="cloudflareinsights"]')

afterEach(() => {
  script()?.remove()
  vi.unstubAllEnvs()
})

describe('Beacon', () => {
  it('adds the Cloudflare script once, carrying the site token', () => {
    vi.stubEnv('VITE_CF_ANALYTICS_TOKEN', 'abc123')
    render(<Beacon />)
    render(<Beacon />)
    expect(document.querySelectorAll('script[src*="cloudflareinsights"]')).toHaveLength(1)
    expect(JSON.parse(script()!.dataset.cfBeacon!)).toEqual({ token: 'abc123' })
  })

  it('adds nothing when the build has no token', () => {
    vi.stubEnv('VITE_CF_ANALYTICS_TOKEN', '')
    render(<Beacon />)
    expect(script()).toBeNull()
  })
})
