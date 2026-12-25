// @vitest-environment node
import { expect, it } from 'vitest'
import { getRedirectUrl, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'
import nextConfig from '../../next.config.js'

const goesTo = async (url: string) => {
  const res = await unstable_getResponseFromNextConfig({ url, nextConfig })
  return getRedirectUrl(res)
}

const OLD = ['https://bykonsol.vercel.app', 'https://bykonsol.app']

it.each([
  ['/', '/'],
  ['/login', '/login'],
  ['/reset?token_hash=a%2Bb', '/reset?token_hash=a%2Bb'],
  ['/admin/items/7', '/admin/items/7'],
  ['/my-map/full', '/my-map/full'],
])('the old addresses send %s to the new one', async (from, to) => {
  for (const old of OLD) expect(await goesTo(`${old}${from}`)).toBe(`https://mylogistics.bykonsol.app${to}`)
})

it.each(['/api/whatsapp/webhook', '/map-sw.js', '/manifest.webmanifest', '/_next/static/a.js'])(
  'keeps %s on the old addresses',
  async path => {
    for (const old of OLD) expect(await goesTo(`${old}${path}`)).toBeNull()
  },
)

it.each(['https://mylogistics.bykonsol.app', 'https://bykonsol-test.vercel.app', 'http://localhost:3000'])(
  'leaves %s where it is',
  async site => expect(await goesTo(`${site}/login`)).toBeNull(),
)
