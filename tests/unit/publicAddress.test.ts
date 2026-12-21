// ASC-19: a host name from user data may only lead to public addresses (CWE-918, DNS rebinding).
import type { LookupAddress } from 'node:dns'
import { describe, expect, it } from 'vitest'
import { isPublicAddress, publicLookup } from '@/infra/http/publicAddress'

describe('isPublicAddress', () => {
  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111'])('allows %s', ip =>
    expect(isPublicAddress(ip)).toBe(true),
  )
  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:10.0.0.1',
    '64:ff9b::a00:1',
    'fd00::1',
    'fe80::1',
    '2002:a00:1::',
    'not an address',
  ])('refuses %s', ip => expect(isPublicAddress(ip)).toBe(false))
})

describe('publicLookup', () => {
  const answer = (...ips: string[]) => {
    const list: LookupAddress[] = ips.map(address => ({ address, family: address.includes(':') ? 6 : 4 }))
    return publicLookup((_host, cb) => cb(null, list))
  }
  const run = (lookup: ReturnType<typeof publicLookup>, all = false) =>
    new Promise((resolve, reject) =>
      lookup('files.example.com', { all }, (err, address) => (err ? reject(err) : resolve(address))),
    )

  it('returns the checked address', async () => {
    expect(await run(answer('8.8.8.8'))).toBe('8.8.8.8')
    expect(await run(answer('8.8.8.8'), true)).toEqual([{ address: '8.8.8.8', family: 4 }])
  })
  it('refuses a host with any private address, or none', async () => {
    await expect(run(answer('10.0.0.5'))).rejects.toThrow('not a public address')
    await expect(run(answer('8.8.8.8', '127.0.0.1'))).rejects.toThrow('not a public address')
    await expect(run(answer())).rejects.toThrow('not a public address')
  })
})
