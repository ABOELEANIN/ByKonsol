// @vitest-environment jsdom
// The start page while it is edited in place, and the page that connects WeCom.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_CONTENT, type LandingContent } from '@/components/landing/content'
import { editable } from '@/components/landing/editing'
import LandingView from '@/components/landing/LandingView'
import WecomSetupClient from '@/features/messaging/components/WecomSetupClient'
import { partOf } from './support/part'

let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
beforeEach(() => {
  // jsdom does not know innerText
  Object.defineProperty(HTMLElement.prototype, 'innerText', {
    configurable: true,
    get() {
      return this.textContent
    },
    set(text: string) {
      this.textContent = text
    },
  })
})
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const site = async () => {
  let now = DEFAULT_CONTENT
  const editLink = vi.fn()
  const edit = {
    editLink,
    set: (fn: (c: LandingContent) => LandingContent) => {
      now = fn(now)
    },
  }
  const shown = await partOf(LandingView, { c: now, edit })
  page = shown
  const redraw = () => shown.show({ c: now, edit })
  const items = (i: number) => editable(now.sections[i]).items
  return { now: () => now, items, redraw, editLink }
}
const first = <T extends HTMLElement>(what: string) => page.at.querySelector<T>(what) as T
const write = (on: HTMLElement, text: string, key?: string) =>
  act(async () => {
    on.focus()
    on.textContent = text
    if (key) on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    else on.blur()
  })

it('a visitor sees the page without anything to edit', async () => {
  const c = structuredClone(DEFAULT_CONTENT)
  c.sections[1].show = false
  page = await partOf(LandingView, { c })
  expect(page.text()).toContain('Explore a shipment workflow')
  expect(page.text()).not.toContain('From customs filing to landed cost')
  expect(page.at.querySelector('[contenteditable],[role=toolbar],.lv-hidden')).toBeNull()
  expect(first<HTMLAnchorElement>('a.nav-login').getAttribute('href')).toBe('/login')
})

it('a text is changed in place with Enter; Escape puts the old one back', async () => {
  const s = await site()
  const title = first('[data-hint="Headline, first line"]')
  await write(title, 'SHIPPING', 'Escape')
  expect(s.now().hero.title1).toBe(DEFAULT_CONTENT.hero.title1)
  await write(title, 'SHIPPING', 'Enter')
  expect(s.now().hero.title1).toBe('SHIPPING')
  await write(first('[data-hint="Brand name"]'), 'KONSOL 2')
  await write(first('[data-hint="Tagline"]'), 'Moves')
  await write(first('[data-hint="Footer note"]'), 'Cairo')
  expect([s.now().brand, s.now().footer.note]).toEqual([{ name: 'KONSOL 2', tagline: 'Moves' }, 'Cairo'])
  const paste = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), {
    clipboardData: { getData: () => 'plain' },
  })
  document.execCommand = vi.fn()
  await act(async () => void title.dispatchEvent(paste))
  expect(document.execCommand).toHaveBeenCalledWith('insertText', false, 'plain')
})

it('cards are moved, coloured, copied, removed and added', async () => {
  const s = await site()
  const names = () => s.items(0).map(i => i.name)
  const before = names()
  await page.press('Move later')
  expect(names().slice(0, 2)).toEqual([before[1], before[0]])
  await s.redraw()
  await page.press('Duplicate')
  expect(names().slice(0, 2)).toEqual([before[1], before[1]])
  expect(new Set(s.items(0).map(i => i.id)).size).toBe(5)
  await s.redraw()
  await page.press('Remove card')
  await page.press('Colour #FBBF24')
  await page.type('#123456', '.lv-tools input[type=color]')
  expect(s.items(0)[0].color).toBe('#123456')
  await s.redraw()
  await page.press('+ Add point')
  expect(s.items(0)[0].features?.at(-1)).toBe('New point')
  await s.redraw()
  await write(first('[data-hint=Point]'), '')
  expect(s.items(0)[0].features).not.toContain(DEFAULT_CONTENT.sections[0].type)
  await page.press('+ Add card')
  expect(names().at(-1)).toBe('New card')
})

it('sections are moved, hidden, shown, named in the menu and removed', async () => {
  const s = await site()
  const order = () => s.now().sections.map(x => x.id)
  const [a, b, ...rest] = order()
  await page.press('Move section down')
  expect(order()).toEqual([b, a, ...rest])
  await s.redraw()
  await page.press('Hide')
  await s.redraw()
  expect(page.text()).toContain('Hidden section: From customs filing to landed cost')
  await page.press('Show on page')
  expect(s.now().sections[0].show).toBe(true)
  await s.redraw()
  await page.type('Zones', '.lv-navlabel input')
  expect(s.now().sections[0].navLabel).toBe('Zones')
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  // the steps of the sample workspace have a button of this name too
  const remove = () => act(async () => first('[role=toolbar][aria-label^="Section tools"] button:last-child').click())
  await remove()
  expect(order()).toContain(b)
  ask.mockReturnValue(true)
  await remove()
  expect(order()).not.toContain(b)
})

it('a button of the page opens its own editor and not its address', async () => {
  const s = await site()
  for (const at of ['.nav-login', '.nav-cta', '.hero .btn-primary', '.hero .btn-ghost', '.cta-section .btn-primary']) {
    await act(async () => first(at).click())
    const [get, put] = s.editLink.mock.lastCall as [
      (c: LandingContent) => { href: string },
      (c: LandingContent, l: { label: string; href: string }) => LandingContent,
    ]
    expect(get(put(DEFAULT_CONTENT, { label: 'New', href: '/new' })).href).toBe('/new')
  }
  expect(s.editLink).toHaveBeenCalledTimes(5)
})

type Reply = { status?: number; body: unknown }
const wecom = async (replies: Record<string, Reply | ((body: unknown) => Reply)>) => {
  const asked = vi.fn(async (path: string, init?: { body?: string }) => {
    const found = replies[`${init?.body ? 'POST ' : ''}${path}`]
    const { status = 200, body } = typeof found === 'function' ? found(JSON.parse(init?.body || 'null')) : found
    return Response.json(body, { status })
  })
  vi.stubGlobal('fetch', asked)
  page = await partOf(WecomSetupClient, { organizations: [{ id: 'o1', name: 'Nile' }] })
  await page.unfold()
  return { replies, asked }
}
const setup = {
  ...{ corp_id: 'wabcdefgh12', token: 'tok', aes_key: 'aes', relay_url: '', has_relay_key: false },
  ...{ callback_ok_at: null, callback: 'https://x/api/wecom' },
}

it('WeCom that cannot be read says so and is asked again', async () => {
  const { replies } = await wecom({ '/api/wecom/status': { status: 500, body: { error: 'No connection' } } })
  expect(page.text()).toContain('No connection')
  replies['/api/wecom/status'] = { body: { ready: false, setup } }
  await page.press('TRY AGAIN')
  await page.unfold()
  expect(page.text()).toContain('WeCom has not checked this address yet.')
  expect(page.text()).not.toContain('No connection')
})

it('the keys are saved only when they work, and are then taken out of the form', async () => {
  const { replies, asked } = await wecom({
    '/api/wecom/status': { body: { ready: false, setup } },
    'POST /api/wecom/setup': { status: 400, body: { error: 'Wrong secret' } },
    '/api/wecom/accounts': { body: { accounts: [] } },
  })
  await page.type('s3', 'input[type=password]')
  await page.press('TEST AND SAVE')
  expect(page.text()).toContain('Wrong secret')
  expect(first<HTMLInputElement>('input[type=password]').value).toBe('s3')
  replies['POST /api/wecom/setup'] = { body: { connected: true } }
  replies['/api/wecom/status'] = { body: { ready: true, setup: { ...setup, callback_ok_at: '2026-12-24T08:00:00Z' } } }
  await page.press('TEST AND SAVE')
  expect(page.text()).toContain('Saved. WeCom is connected.')
  expect(page.text()).toContain('✓ WeCom reached MyLogistics on')
  expect(first<HTMLInputElement>('input[type=password]').value).toBe('')
  expect(asked).toHaveBeenCalledWith('/api/wecom/accounts', expect.anything())
})

it('each account of WeCom gets its organization; a refusal is told', async () => {
  const account = { open_kfid: 'k1', name: 'Nile help', organization_id: null, link_url: null, sync_error: null }
  const { replies } = await wecom({
    '/api/wecom/status': { body: { ready: true, setup } },
    '/api/wecom/accounts': { body: { accounts: [account] } },
    'POST /api/wecom/accounts': { status: 409, body: {} },
  })
  expect(page.text()).toContain('NOT IN USE')
  await page.type('o1', 'select')
  expect(page.text()).toContain('No answer')
  replies['POST /api/wecom/accounts'] = { body: {} }
  replies['/api/wecom/accounts'] = { body: { accounts: [{ ...account, organization_id: 'o1' }] } }
  await page.type('o1', 'select')
  expect(page.text()).not.toContain('NOT IN USE')
  expect(page.text()).toContain('IN USE')
})
