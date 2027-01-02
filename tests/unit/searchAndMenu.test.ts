// @vitest-environment jsdom
// The two ways to a page: the search of the portal and the side menu, on a computer and on a phone.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Sidebar from '@/features/navigation/components/Sidebar'
import type { Role } from '@/features/navigation/components/sidebarNav'
import GlobalSearch from '@/shared/ui/GlobalSearch'
import { SEARCH_RECENT_KEY } from '@/infra/cache/privateKeys'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown, path: '/shipments', asked: '' }))
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => backend.path,
  useSearchParams: () => new URLSearchParams(backend.asked),
}))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
let phone: boolean
beforeEach(() => {
  server = fakeDb()
  const auth = { ...server.db.auth, getUserIdentities: async () => ({ data: { identities: [] }, error: null }) }
  backend.is = { ...server.db, auth }
  Object.assign(backend, { path: '/shipments', asked: '' })
  phone = false
  localStorage.clear()
  Object.values(router).forEach(go => go.mockClear())
  const media = () => ({ matches: phone, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  vi.stubGlobal('matchMedia', media)
})
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
})
const later = (ms = 0) => act(async () => void (await new Promise(done => setTimeout(done, ms))))
const key = (name: string, on: EventTarget, more = {}) =>
  act(
    async () =>
      void on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more })),
  )

const answers = (ask: (url: string) => Response | Promise<Response>) => {
  const asked = vi.fn(async (url: string) => ask(url))
  vi.stubGlobal('fetch', asked)
  return asked
}
const search = async () => {
  page = await partOf(GlobalSearch, {})
  return page.at.querySelector('input') as HTMLInputElement
}
const NILE = { type: 'Organization', id: 'o1', title: 'Nile Foods', sub: 'EG', href: '/platform/organizations/o1' }

it('the search finds pages at once and the rest from the server, and Enter opens the best', async () => {
  const asked = answers(() => Response.json({ hits: [NILE] }))
  const box = await search()
  await page.type('nile')
  await later(250)
  expect(asked.mock.calls.map(c => c[0])).toEqual(['/api/search?q=nile'])
  expect(page.text()).toContain('Nile Foods')
  await key('Tab', box)
  expect(box.value).toBe('nile Foods')
  await later(250)
  await key('Enter', box)
  expect(router.push).toHaveBeenCalledWith(NILE.href)
  expect(box.value).toBe('')
  expect(JSON.parse(localStorage.getItem(SEARCH_RECENT_KEY) || '')).toEqual(['nile Foods'])
})

it('a search that got no answer says so, and does not say that nothing matches', async () => {
  let works = false
  answers(() => (works ? Response.json({ hits: [] }) : Response.json({ error: 'busy' }, { status: 500 })))
  await search()
  await page.type('zzqq')
  await later(250)
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Something went wrong')
  expect(page.text()).not.toContain('Nothing matches')
  works = true
  await page.type('zzqqx')
  await later(250)
  expect(page.at.querySelector('[role=alert]')).toBeNull()
  expect(page.text()).toContain('Nothing matches')
})

it('the arrows stay inside the finds, also when there are none', async () => {
  answers(() => Response.json({ hits: [] }))
  const box = await search()
  await page.type('zzqq')
  await later(250)
  await key('ArrowDown', box)
  await page.type('')
  expect(box.getAttribute('aria-activedescendant')).toBe('byk-s-0')
  await key('ArrowDown', box)
  await key('ArrowDown', box)
  await key('ArrowUp', box)
  expect(box.getAttribute('aria-activedescendant')).toBe('byk-s-1')
  await key('Escape', box)
  expect(box.getAttribute('aria-expanded')).toBe('false')
})

it('Ctrl K and / open the search, not while something else is typed; a click beside it closes it', async () => {
  localStorage.setItem(SEARCH_RECENT_KEY, '{"broken":true}')
  const box = await search()
  const other = document.body.appendChild(document.createElement('textarea'))
  const open = () => box.getAttribute('aria-expanded') === 'true'
  await key('/', other)
  expect(open()).toBe(false)
  await key('/', document.body)
  expect(open()).toBe(true)
  await act(async () => void other.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
  expect(open()).toBe(false)
  await key('k', other, { ctrlKey: true })
  expect(open()).toBe(true)
  other.remove()
})

const menu = async (role: Role | null, more = {}) => {
  const me = {
    ...{ full_name: 'Mona', username: 'mona', organization_name: 'Nile', portal_role: role },
    ...{ isPlatformAdmin: false, canBuildProcesses: false, ...more },
  }
  page = await partOf(Sidebar, { me })
  await later()
}
const side = () => page.at.querySelector('#byk-side') as HTMLElement
const pages = () => [...side().querySelectorAll('nav a')].map(a => a.getAttribute('href'))

it('the menu shows only what this person may open; the group of the open page cannot be closed', async () => {
  await menu('stakeholder_user')
  await page.unfold()
  expect(pages()).not.toContain('/platform/organizations')
  await page.leave()
  await menu('super_admin', { canBuildProcesses: true })
  await page.unfold()
  expect(pages()).toContain('/platform/organizations')
  const stays = side().querySelector<HTMLButtonElement>('button[title="The page you are on is in this group"]')
  await act(async () => stays?.click())
  expect(stays?.getAttribute('aria-expanded')).toBe('true')
  const other = side().querySelector<HTMLButtonElement>('nav button[title="Collapse"]')
  const before = pages().length
  await act(async () => other?.click())
  expect(pages().length).toBeLessThan(before)
  const kept = Object.values(JSON.parse(localStorage.getItem('byk-side-groups') || '{}'))
  expect(kept).toContain(false)
})

it('the modules and the signed-in person are closed blocks; what is opened stays open the next time', async () => {
  await menu('logistics_manager')
  const heads = () => [...side().querySelectorAll<HTMLButtonElement>('.byk-side-block')]
  const states = () => heads().map(h => h.getAttribute('aria-expanded'))
  expect(states()).toEqual(['false', 'false'])
  expect(heads()[1].textContent).toBe('Mona')
  expect(side().querySelector('.byk-foot-role')).toBeNull()
  await act(async () => heads()[1].click())
  expect(side().querySelector('.byk-foot-role')).not.toBeNull()
  await page.leave()
  await menu('logistics_manager')
  expect(states()).toEqual(['false', 'true'])
  await act(async () => heads()[0].click())
  expect(states()).toEqual(['true', 'true'])
})

it('a line for one part of a page is marked while the page shows that part', async () => {
  // the lines of Customs show once the modules of the organization are known
  const modules = [{ code: 'CST', enabled: true }]
  const { db } = fakeDb({ 'rpc.fn_modules_get': { off: [], modules } })
  Object.assign(backend, { is: { ...db, auth: (backend.is as typeof db).auth } })
  Object.assign(backend, { path: '/customs/files', asked: 'page=2&way=EXPORT' })
  await menu('logistics_manager')
  await page.unfold()
  const marked = [...side().querySelectorAll<HTMLElement>('nav a')].filter(a => a.style.background.startsWith('rgba'))
  expect(marked.map(a => a.getAttribute('href'))).toEqual(['/customs/files?way=EXPORT'])
})

it('an unpinned menu is a rail that opens under the pointer, and stays so the next time', async () => {
  await menu('super_admin')
  const pin = () => side().querySelector<HTMLButtonElement>('.byk-side-pin')
  await act(async () => pin()?.click())
  expect(side().style.width).toBe('56px')
  expect(pin()).toBeNull()
  await act(async () => void side().dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
  expect(side().style.width).toBe('293px')
  await act(async () => void side().dispatchEvent(new MouseEvent('mouseout', { bubbles: true })))
  expect(side().style.width).toBe('56px')
  await page.leave()
  await menu('super_admin')
  expect(side().style.width).toBe('56px')
})

it('on a phone the menu slides in with the keyboard, and Escape gives it back', async () => {
  phone = true
  await menu(null)
  expect(side().hasAttribute('inert')).toBe(true)
  await page.press('Open menu')
  expect(side().hasAttribute('inert')).toBe(false)
  expect(document.activeElement).toBe(page.button('Close menu'))
  await key('Escape', document)
  expect(side().hasAttribute('inert')).toBe(true)
  expect(document.activeElement).toBe(page.button('Open menu'))
})
