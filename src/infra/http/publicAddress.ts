// Which IP addresses the server may connect to when the URL came from user data (CWE-918, ASC-19).
import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import { BlockList, isIP, type LookupFunction } from 'node:net'

/** IPv4 ranges that are not public hosts (IANA special-purpose registry). */
const NOT_PUBLIC_V4 = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3], // multicast, reserved, broadcast
] as const)
  NOT_PUBLIC_V4.addSubnet(net, bits, 'ipv4')

/** Public IPv6 is 2000::/3, minus the ranges that wrap an IPv4 address or are for documentation. */
const GLOBAL_V6 = new BlockList()
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6')
const NOT_PUBLIC_V6 = new BlockList()
NOT_PUBLIC_V6.addSubnet('2001::', 23, 'ipv6') // special purpose, includes Teredo
NOT_PUBLIC_V6.addSubnet('2001:db8::', 32, 'ipv6')
NOT_PUBLIC_V6.addSubnet('2002::', 16, 'ipv6') // 6to4
NOT_PUBLIC_V6.addSubnet('3fff::', 20, 'ipv6')

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip)
  if (family === 4) return !NOT_PUBLIC_V4.check(ip, 'ipv4')
  if (family === 6) return GLOBAL_V6.check(ip, 'ipv6') && !NOT_PUBLIC_V6.check(ip, 'ipv6')
  return false
}

type Resolve = (host: string, cb: (err: Error | null, addresses: LookupAddress[]) => void) => void
const resolveAll: Resolve = (host, cb) => dnsLookup(host, { all: true }, cb)

/**
 * A DNS lookup for http(s).request that fails unless every address of the host is public. The connection uses
 * the addresses returned here, so a second DNS answer cannot swap in a private one (DNS rebinding).
 */
export const publicLookup =
  (resolve: Resolve = resolveAll): LookupFunction =>
  (host, options, callback) =>
    resolve(host, (err, addresses) => {
      if (!err && (!addresses.length || !addresses.every(a => isPublicAddress(a.address))))
        err = new Error('The host is not a public address')
      if (err) return callback(err, '', 0)
      if (options.all) return callback(null, addresses)
      callback(null, addresses[0].address, addresses[0].family)
    })
