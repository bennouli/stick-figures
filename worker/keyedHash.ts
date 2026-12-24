/**
 * What the database keeps of a value that it has to recognise and must not tell: the value's HMAC-SHA-256 under the
 * server's secret, in hex. A hash without a key would be no protection. A code has six digits and there are only so
 * many network addresses, so whoever reads the hash finds the value by hashing every one. The secret is not in the
 * database.
 *
 * The secret also signs the session cookies. `use` stands in front of the value and keeps the uses apart: nothing
 * signed for one purpose is a valid hash for another.
 */
export async function keyedHash(secret: string, use: 'sign-in-code' | 'network-address', value: string): Promise<string> {
  const bytes = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', bytes.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const hash = await crypto.subtle.sign('HMAC', key, bytes.encode(`${use}:${value}`))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
