// A mail server from user data may only be a public address on a mail port, and the name is checked once (CWE-918).
import type { LookupAddress } from 'node:dns'
import { describe, expect, it } from 'vitest'
import { mailHost } from '@/features/messaging/lib/mailHost'
import { publicLookup } from '@/infra/http/publicAddress'

const dns = (...ips: string[]) => {
  const list: LookupAddress[] = ips.map(address => ({ address, family: address.includes(':') ? 6 : 4 }))
  return publicLookup((_host, cb) => cb(null, list))
}

describe('mailHost', () => {
  it('connects to the checked address and keeps the name for the certificate', async () => {
    const at = await mailHost('imap', ' imap.example.com ', 993, dns('2606:4700:4700::1111', '8.8.8.8'))
    expect(at).toEqual({ host: '8.8.8.8', port: 993, servername: 'imap.example.com' })
  })
  it.each(['127.0.0.1', '10.0.0.5', '169.254.169.254', '::1'])('refuses %s as if the name did not exist', async ip => {
    await expect(mailHost('smtp', 'mail.example.com', 465, dns(ip))).rejects.toMatchObject({ code: 'ENOTFOUND' })
  })
  it('refuses a name with one private address among public ones', async () => {
    await expect(mailHost('smtp', 'm.example.com', 587, dns('8.8.8.8', '10.0.0.5'))).rejects.toMatchObject({
      code: 'ENOTFOUND',
    })
  })
  it.each([
    ['imap', 22],
    ['imap', 465],
    ['smtp', 5432],
    ['smtp', 993],
  ] as const)('refuses %s on port %i', async (kind, port) => {
    await expect(mailHost(kind, 'm.example.com', port, dns('8.8.8.8'))).rejects.toMatchObject({ code: 'ECONNREFUSED' })
  })
})
