// Checks shared by the public registration and password routes. Server only.
import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'

const LIVE = 'https://bykonsol.vercel.app'
const HOSTS = [LIVE, 'https://bykonsol-test.vercel.app']

/** Where links in e-mails point: one of our own addresses, never a host name taken from the request */
export function linkOrigin(origin: string, dev = process.env.NODE_ENV !== 'production') {
  if (HOSTS.includes(origin)) return origin
  if (dev && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return origin
  return LIVE
}

/** Rate-limit key: hashed, so the log holds no address */
export const rateKey = (kind: string, v: string) =>
  `${kind}:${createHash('sha256').update(v.trim().toLowerCase()).digest('hex').slice(0, 32)}`

export const clientIp = (req: NextRequest) =>
  (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown'

/** Hash of a recovery code, tied to the person so equal codes give different hashes */
export const codeHash = (user: string, code: string) => createHash('sha256').update(`${user}:${code}`).digest('hex')
