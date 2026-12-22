import { useEffect } from 'react'

const SRC = 'https://static.cloudflareinsights.com/beacon.min.js'

/**
 * Loads Cloudflare Web Analytics. Render it only once the visitor has consented.
 * The site token comes from the build setting VITE_CF_ANALYTICS_TOKEN; without it nothing loads.
 */
export function Beacon() {
  useEffect(() => {
    const token = import.meta.env.VITE_CF_ANALYTICS_TOKEN
    if (!token || document.querySelector(`script[src="${SRC}"]`)) return
    const script = document.createElement('script')
    script.type = 'module'
    script.src = SRC
    script.dataset.cfBeacon = JSON.stringify({ token })
    document.body.append(script)
  }, [])
  return null
}
