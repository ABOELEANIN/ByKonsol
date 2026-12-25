// @vitest-environment node
import { expect, it } from 'vitest'
import { getRedirectUrl, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'
import nextConfig from '../../next.config.js'

const goesTo = async (url: string) => {
  const res = await unstable_getResponseFromNextConfig({ url, nextConfig })
  return getRedirectUrl(res)
}

it.each([
  ['/', '/'],
  ['/login', '/login'],
  ['/reset?token_hash=a%2Bb', '/reset?token_hash=a%2Bb'],
  ['/admin/items/7', '/admin/items/7'],
  ['/my-map/full', '/my-map/full'],
])('the old address sends %s to the new one', async (from, to) =>
  expect(await goesTo(`https://bykonsol.vercel.app${from}`)).toBe(`https://bykonsol.app${to}`),
)

it.each(['/api/whatsapp/webhook', '/map-sw.js', '/manifest.webmanifest', '/_next/static/a.js'])(
  'keeps %s on the old address',
  async path => expect(await goesTo(`https://bykonsol.vercel.app${path}`)).toBeNull(),
)

it.each(['https://bykonsol.app', 'https://bykonsol-test.vercel.app', 'http://localhost:3000'])(
  'leaves %s where it is',
  async site => expect(await goesTo(`${site}/login`)).toBeNull(),
)
