// @vitest-environment jsdom
// The website editor, the words of the sign-in page, the choice of a language and the icon library, as a person uses them.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const { client, app } = vi.hoisted(() => ({ client: { db: {} as object }, app: { installed: false } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/lib/pwa', () => ({ isStandalone: () => app.installed, STANDALONE_JS: 'false' }))
import { DEFAULT_CONTENT, type Link } from '@/components/landing/content'
import LanguageGate, { LanguageChip } from '@/components/landing/LanguageGate'
import { DEFAULT_LOGIN, loginBackground, normalizeLogin, useLoginContent } from '@/components/login/loginContent'
import IconLibrary from '@/features/platform/components/icons/IconLibrary'
import { LinkEditor } from '@/features/platform/components/website/editor/LinkEditor'
import WebsiteEditor from '@/features/platform/components/website/WebsiteEditor'
import { OWN_ICONS_STYLE } from '@/shared/lib/ownIcons'

const NO = { error: { message: 'Not allowed' } }
const T1 = '2026-12-24T08:00:00Z'
let server: ReturnType<typeof fakeDb>
let page: { leave: () => Promise<unknown> }
const start = (answers: Record<string, unknown> = {}) => {
  server = fakeDb(answers)
  client.db = server.db
}
const kept = async <T>(opened: Promise<T & typeof page>) => {
  const p = await opened
  page = p
  return p
}
// what jsdom does not have: the words as they look on the screen
Object.defineProperty(HTMLElement.prototype, 'innerText', {
  configurable: true,
  get(this: HTMLElement) {
    return this.textContent
  },
  set(this: HTMLElement, text: string) {
    this.textContent = text
  },
})
const wait = (ms: number) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  app.installed = false
  start()
})
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the website editor', () => {
  const open = async () => {
    start({ site_content: { content: DEFAULT_CONTENT, updated_at: T1 }, 'rpc.fn_publish_site': '2026-12-24T10:00:00Z' })
    const p = await kept(partOf(WebsiteEditor, { initial: DEFAULT_CONTENT, publishedAt: T1, publishedBy: 'Mona' }))
    // the page itself comes after the bar
    await act(() => vi.waitFor(() => expect(p.at.querySelector('.byk-land')).not.toBeNull()))
    return p
  }

  it('says who published last, shows the page as on a phone, and has one panel open at a time', async () => {
    const p = await open()
    expect(p.text()).toContain('by Mona')
    await p.press('Phone')
    expect(p.at.querySelector('.we-stage')?.className).toContain('phone')
    await p.press('Style')
    expect(p.button('Style')?.getAttribute('aria-expanded')).toBe('true')
    await p.press('Add section')
    expect(p.button('Style')?.getAttribute('aria-expanded')).toBe('false')
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(p.button('Add section')?.getAttribute('aria-expanded')).toBe('false')
  })

  it('Escape in a box belongs to that box and closes nothing else', async () => {
    const p = await open()
    await p.press('Style')
    const box = p.at.appendChild(document.createElement('input'))
    await act(async () => box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(p.button('Style')?.getAttribute('aria-expanded')).toBe('true')
    box.remove()
  })

  it('a button is changed beside it, undone, done again and published', async () => {
    const p = await open()
    const edit = [...p.at.querySelectorAll<HTMLElement>('.lv-btn-ed')].find(b =>
      b.textContent?.startsWith(DEFAULT_CONTENT.nav.login.label),
    )
    await act(async () => edit?.click())
    expect(p.at.querySelector('[role=dialog]')).not.toBeNull()
    await p.type('Enter', '[role=dialog] input')
    await p.press('Apply')
    expect(p.at.querySelector('[role=dialog]')).toBeNull()
    expect(p.text()).toContain('Unpublished changes')
    await p.press('Undo')
    expect(p.button('Publish')?.disabled).toBe(true)
    await p.press('Redo')
    await p.press('Publish')
    expect(server.last('rpc.fn_publish_site', 'call')).toMatchObject({
      p_key: 'landing',
      p_content: { nav: { login: { label: 'Enter', href: '/login' } } },
    })
    expect(p.text()).toContain('by you')
  })
})

describe('where a button of the website leads', () => {
  const onSave = vi.fn()
  const onClose = vi.fn()
  const sections = DEFAULT_CONTENT.sections
  const open = async (link: Link, content = DEFAULT_CONTENT) => {
    onSave.mockClear()
    return kept(partOf(LinkEditor, { at: { get: () => link, put: c => c, x: 0, y: 0 }, c: content, onSave, onClose }))
  }

  it('to an e-mail, a section or another web page', async () => {
    const p = await open({ label: 'Go', href: '/login' })
    await p.press('A demo-request')
    await p.press('Apply')
    expect(onSave.mock.calls.at(-1)?.[0].href).toMatch(/^mailto:/)
    await p.press('A section')
    await p.press('Apply')
    expect(onSave.mock.calls.at(-1)?.[0].href).toBe(`#${sections.find(s => s.show)?.id}`)
    await p.press('Another web page')
    await p.type('nowhere', '[aria-label="Web address"]')
    expect(p.button('Apply')?.disabled).toBe(true)
    await p.type('https://example.com', '[aria-label="Web address"]')
    await p.press('Apply')
    expect(onSave).toHaveBeenLastCalledWith({ label: 'Go', href: 'https://example.com' })
    await p.press('The sign-in')
    await p.type(' Enter here ', 'input:not([type=radio])')
    await act(async () =>
      p.at
        .querySelector('input:not([type=radio])')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    )
    expect(onSave).toHaveBeenLastCalledWith({ label: 'Enter here', href: '/login' })
    await p.press('Cancel')
    expect(onClose).toHaveBeenCalled()
  })

  it('a hidden section that is chosen already is shown as chosen', async () => {
    const [first, ...rest] = sections
    const c = { ...DEFAULT_CONTENT, sections: [...rest, { ...first, show: false }] }
    const p = await open({ label: 'Go', href: `#${first.id}` }, c)
    expect(p.at.querySelector('select')?.value).toBe(first.id)
  })
})

describe('the words of the sign-in page', () => {
  it('what is missing or wrong falls back to the first design', () => {
    expect(normalizeLogin(null)).toEqual(DEFAULT_LOGIN)
    const odd = normalizeLogin({
      brand: 5,
      signIn: '',
      logo: 'http://x/y.png',
      image: 'data:image/png;base64,A',
      dim: 200,
    })
    expect(odd).toMatchObject({ brand: DEFAULT_LOGIN.brand, signIn: DEFAULT_LOGIN.signIn, logo: '', dim: 90 })
    expect(loginBackground(odd)).toContain('rgba(4,17,26,0.90)')
    expect(loginBackground(DEFAULT_LOGIN)).toBe('var(--byk-bg)')
  })

  it('come from the database and are kept for the next visit', async () => {
    start({ site_content: { content: { brand: 'North Port' } } })
    const s = await kept(screenOf(useLoginContent))
    expect(s.now.is).toMatchObject({ ready: true, c: { brand: 'North Port' } })
    await s.leave()
    start({ site_content: NO })
    const next = await kept(screenOf(useLoginContent))
    expect(next.now.is).toMatchObject({ ready: true, c: { brand: 'North Port' } })
  })

  it('that were taken away are not kept', async () => {
    localStorage.setItem('byk-login-content', JSON.stringify({ brand: 'Old' }))
    const s = await kept(screenOf(useLoginContent))
    expect(s.now.is.c.brand).toBe(DEFAULT_LOGIN.brand)
    expect(localStorage.getItem('byk-login-content')).toBeNull()
  })

  it('without any answer the page still opens', async () => {
    client.db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => new Promise(() => {}) }) }) }) }
    const s = await kept(screenOf(useLoginContent))
    expect(s.now.is.ready).toBe(false)
    await wait(1600)
    expect(s.now.is).toEqual({ ready: true, c: DEFAULT_LOGIN })
  })
})

describe('the choice of a language', () => {
  const place = { reload: vi.fn(), replace: vi.fn(), protocol: 'http:', href: 'http://localhost/' }
  beforeEach(() => {
    place.reload.mockClear()
    place.replace.mockClear()
    vi.stubGlobal('location', place)
  })

  it('is kept for this browser and on the profile, then the page opens again in it', async () => {
    const p = await kept(partOf(LanguageGate, { suggested: 'fr' as const }))
    const german = [...p.at.querySelectorAll('button')].find(b => b.lang === 'de')
    await act(async () => german?.click())
    expect(document.cookie).toContain('byk_lang=de')
    expect(localStorage.getItem('byk_lang_chosen')).toBe('de')
    expect(server.calls.some(c => c.on.startsWith('rpc.') && JSON.stringify(c.value).includes('de'))).toBe(true)
    expect(place.reload).toHaveBeenCalled()
  })

  it('is asked for on the first visit only, and again when the person wants it', async () => {
    const chip = { locale: 'tr' as const }
    const first = await kept(partOf(LanguageChip, chip))
    expect(first.at.querySelector('#byk-gate-ov')).not.toBeNull()
    await first.leave()
    sessionStorage.setItem('byk_gate_tab', '1')
    const next = await kept(partOf(LanguageChip, chip))
    expect(next.at.querySelector('#byk-gate-ov')).toBeNull()
    await act(async () => next.at.querySelector('button')?.click())
    expect(sessionStorage.getItem('byk_gate_tab')).toBeNull()
    expect(place.reload).toHaveBeenCalled()
  })

  it('the installed app goes on to the sign-in page', async () => {
    app.installed = true
    sessionStorage.setItem('byk_gate_tab', '1')
    await kept(partOf(LanguageChip, { locale: 'en' as const }))
    expect(place.replace).toHaveBeenCalledWith('/login')
  })
})

describe('the icon library', () => {
  const ROW = { name: 'orders', note: 'From the designer', updated_at: T1 }
  const card = (p: Awaited<ReturnType<typeof partOf>>) => p.at.querySelector<HTMLElement>('li')!
  const click = (at: HTMLElement, name: string) =>
    act(async () => [...at.querySelectorAll('button')].find(b => b.textContent === name)?.click())

  it('that cannot be read says why and is asked for again', async () => {
    start({ app_icons: NO })
    const p = await kept(partOf(IconLibrary, {}))
    expect(p.text()).toContain('Not allowed')
    server.answers.app_icons = []
    await p.press('Try again')
    expect(p.text()).toContain('ICONS IN USE AND ICONS STILL NEEDED')
  })

  it('finds an icon by its name, and takes an uploaded picture away again', async () => {
    const style = document.head.appendChild(document.createElement('style'))
    style.id = OWN_ICONS_STYLE
    const told = vi.fn(async () => new Response())
    vi.stubGlobal('fetch', told)
    start({ app_icons: [], 'app_icons.delete': [{ name: 'x' }] })
    const name = 'the-shipment'
    server.answers.app_icons = [{ ...ROW, name }]
    const again = await kept(partOf(IconLibrary, {}))
    await again.type(name, 'input[type=search]')
    expect(again.text()).toContain('From the designer')
    expect(style.textContent).toContain(name)
    const mine = again.at.querySelector<HTMLElement>(`[data-testid="icon-${name}"]`)!
    server.answers.app_icons = []
    await click(mine, 'REMOVE MY PICTURE')
    expect(told).toHaveBeenCalledWith('/api/icons', { method: 'POST' })
    expect(again.text()).toContain('The first picture is back.')
    expect(again.text()).not.toContain('YOUR PICTURE')
    style.remove()
  })

  it('a picture is made square, shown before it is saved, and a refusal keeps the window open', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')))
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }))
    let good = false
    class Picture {
      naturalWidth = 400
      naturalHeight = 200
      onload = () => {}
      onerror = () => {}
      set src(_: string) {
        setTimeout(() => (good ? this.onload() : this.onerror()))
      }
    }
    vi.stubGlobal('Image', Picture)
    const drawImage = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/webp;base64,AA')
    start({ app_icons: [], 'app_icons.upsert': NO })
    const p = await kept(partOf(IconLibrary, {}))
    expect(card(p)).toBeNull() // every group is closed at first
    await p.type('orders', 'input[type=search]')
    await act(async () => card(p).querySelector('button')?.click())
    const pick = async (nth: number) => {
      const box = p.at.querySelectorAll<HTMLInputElement>('input[type=file]')[nth]
      Object.defineProperty(box, 'files', { configurable: true, value: [new File(['x'], 'icon.png')] })
      await act(async () => void box.dispatchEvent(new Event('change', { bubbles: true })))
      await wait(5)
    }
    await pick(0)
    expect(p.text()).toContain('This file is not a picture')
    expect(p.button('SAVE FOR EVERYONE')?.disabled).toBe(true)
    good = true
    await pick(0)
    await pick(1)
    expect(drawImage.mock.calls[0].slice(1)).toEqual([0, 48, 192, 96])
    await p.fill('Note', '  new style ')
    await p.press('SAVE FOR EVERYONE')
    expect(p.at.querySelector('[role=dialog]')).not.toBeNull()
    expect(p.text()).toContain('Not allowed')
    server.answers['app_icons.upsert'] = null
    await p.press('SAVE FOR EVERYONE')
    expect(server.last('app_icons', 'upsert')).toMatchObject({ note: 'new style', dark: 'data:image/webp;base64,AA' })
    expect(p.at.querySelector('[role=dialog]')).toBeNull()
  })
})
