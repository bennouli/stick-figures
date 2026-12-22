// Throwaway Worker for the "Vite PWA build on Cloudflare" ticket. Not for merging.
import { randomBytes, scrypt } from 'node:crypto'

interface Assets {
  fetch(request: Request): Promise<Response>
}

function hash(password: string): Promise<string> {
  // Better Auth's default parameters: scrypt N=16384, r=16, p=1, 64-byte key.
  return new Promise((resolve, reject) => {
    scrypt(password, randomBytes(16), 64, { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 }, (err, key) =>
      err ? reject(err) : resolve(key.toString('hex')),
    )
  })
}

export default {
  async fetch(request: Request, env: { ASSETS: Assets }): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/hello') return Response.json({ from: 'worker', at: new Date().toISOString() })
    // Stands in for a sign-in callback: a top-level navigation the Worker must answer.
    if (url.pathname === '/api/callback') return Response.redirect(new URL('/metronome?from=worker', url).href, 302)
    if (url.pathname === '/api/hash') {
      const started = Date.now()
      const key = await hash('correct horse battery staple')
      return Response.json({ keyLength: key.length / 2, wallMs: Date.now() - started })
    }
    if (url.pathname.startsWith('/api/')) return Response.json({ error: 'not found' }, { status: 404 })
    return env.ASSETS.fetch(request)
  },
}
