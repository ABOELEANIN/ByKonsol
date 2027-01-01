// @vitest-environment node
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { getRedirectUrl, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'
import nextConfig from '../../next.config.js'
import { APP_PAGES, oldAddress } from '@/infra/http/oldAddress'
import { middleware } from '@/middleware'

const NEW = 'https://mylogistics.bykonsol.app'
const COMPANY = ['bykonsol.app', 'www.bykonsol.app', 'BYKONSOL.APP', 'bykonsol.app:443']
const OLD = [...COMPANY, 'bykonsol.vercel.app']

it.each([
  ['/login', '', '/login'],
  ['/shipments/7', '?tab=goods&x=a%2Bb', '/shipments/7?tab=goods&x=a%2Bb'],
  ['/admin/items/7', '', '/admin/items/7'],
  ['/my-map/full', '', '/my-map/full'],
  ['/stakeholders', '', '/stakeholders'],
])('an old link to the app, %s, still opens the page', (path, search, to) => {
  for (const host of OLD) expect(oldAddress(host, path, search)).toEqual({ to: NEW + to })
})

it.each(['/about', '/contact', '/pricing', '/logins', '/customs-services', '/shipments.', '//evil.example', '/LOGIN'])(
  'the company address keeps %s for itself',
  path => {
    for (const host of COMPANY) expect(oldAddress(host, path)).toBe('NOT_HERE')
  },
)
it('its first page is not sent to the app; the first page of the old app address is', () => {
  for (const host of COMPANY) expect(oldAddress(host, '/')).toBeNull()
  expect(oldAddress('bykonsol.vercel.app', '/')).toEqual({ to: `${NEW}/` })
  expect(oldAddress('bykonsol.vercel.app', '/about')).toBeNull()
})

it('codes, keys and places to go to afterwards do not travel along', () => {
  const said =
    '?token_hash=a&code=b&access_token=c&next=https://evil.example&redirect_to=x&returnUrl=y&api_key=k&type=recovery'
  expect(oldAddress('bykonsol.app', '/reset', said)).toEqual({ to: `${NEW}/reset?type=recovery` })
})
it('no path leads to another host', () => {
  for (const path of ['/login//evil.example', '/login/@evil.example', '/login/..%2f..%2f', '/login/\\evil.example'])
    expect(new URL((oldAddress('bykonsol.app', path) as { to: string }).to).host).toBe('mylogistics.bykonsol.app')
})

it.each(['/api/whatsapp/webhook', '/map-sw.js', '/manifest.webmanifest', '/_next/static/a.js', '/logo.png'])(
  'keeps %s on the old addresses',
  path => {
    for (const host of OLD) expect(oldAddress(host, path)).toBeNull()
  },
)

it.each(['mylogistics.bykonsol.app', 'bykonsol-test.vercel.app', 'localhost:3000', 'bykonsol.app.evil.example', null])(
  'leaves %s where it is, so that nothing goes round in circles',
  host => {
    for (const path of ['/', '/login', '/about']) expect(oldAddress(host, path)).toBeNull()
  },
)

// pages made after the address changed: nobody has an old link to them
const LATER = ['connections', 'warehouse', 'provider', 'provider-invoices', 'open-steps', 'tariffs', 'claim-requests']
it('every page the app had is on the list, and the list has only pages that were there', () => {
  const app = join(process.cwd(), 'src/app')
  const pages = [...['(auth)', '(dashboard)'].flatMap(d => readdirSync(join(app, d), { withFileTypes: true }))]
    .filter(d => d.isDirectory())
    .map(d => d.name)
  for (const page of LATER) expect(APP_PAGES, page).not.toContain(page)
  for (const page of [...pages.filter(p => !LATER.includes(p)), 'account', 'mfa', 'start'])
    expect(APP_PAGES, page).toContain(page)
  for (const page of APP_PAGES)
    expect(
      ['stakeholders', 'partner-data'].includes(page) || pages.includes(page) || existsSync(join(app, page)),
      page,
    ).toBe(true)
})

it('the server answers with a redirect that is not permanent, or says that there is no such page', async () => {
  const ask = (url: string) => middleware(new NextRequest(url, { headers: { host: new URL(url).host } }))
  const page = await ask('https://bykonsol.app/orders?find=1')
  expect([page.status, page.headers.get('location')]).toEqual([307, `${NEW}/orders?find=1`])
  expect((await ask('https://bykonsol.app/about')).status).toBe(404)
})
it('no rule for a whole host is left in the settings of the server', async () => {
  for (const url of ['https://bykonsol.app/about', 'https://bykonsol.app/login', 'https://bykonsol.app/'])
    expect(getRedirectUrl(await unstable_getResponseFromNextConfig({ url, nextConfig }))).toBeNull()
})
