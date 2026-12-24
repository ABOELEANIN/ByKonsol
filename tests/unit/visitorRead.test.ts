// What every page shows (tab title, uploaded icons) survives a connection that the database's side has closed.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readOwnIcon, readOwnIconsCss } from '@/lib/siteIcons'
import { readSiteTab } from '@/lib/siteTab.server'
import { DEFAULT_TAB_TITLE } from '@/lib/siteTab'

vi.mock('next/cache', () => ({ unstable_cache: (read: () => unknown) => read }))
const asked = vi.fn<typeof fetch>()
const closed = () => Promise.reject(new TypeError('fetch failed'))
const rows = (...x: object[]) => Promise.resolve(Response.json(x))
const TAB = { tab: { title: ' Our portal ', icon: 'data:x' }, updated_at: '2026-12-24T00:00:00Z' }

beforeEach(() => {
  asked.mockReset()
  vi.stubGlobal('fetch', asked)
})

describe('title and icon of the browser tab', () => {
  it('are asked for once more when the connection was closed', async () => {
    asked.mockImplementationOnce(closed).mockImplementationOnce(() => rows(TAB))
    expect(await readSiteTab()).toEqual({
      title: 'Our portal',
      icon: 'data:x',
      version: String(Date.parse(TAB.updated_at)),
    })
  })
  it('are asked for once more, with a time limit of its own, when the connection stays silent', async () => {
    const silent: typeof fetch = (_, init) =>
      new Promise((_done, fail) => init!.signal!.addEventListener('abort', () => fail(init!.signal!.reason)))
    asked.mockImplementationOnce(silent).mockImplementationOnce((_, init) => {
      expect(init!.signal!.aborted).toBe(false)
      return rows(TAB)
    })
    expect((await readSiteTab()).title).toBe('Our portal')
    expect(asked).toHaveBeenCalledTimes(2)
  })
  it('are the built-in ones when there is no answer, after two attempts', async () => {
    asked.mockImplementation(closed)
    expect(await readSiteTab()).toEqual({ title: DEFAULT_TAB_TITLE, icon: '', version: '0' })
    expect(asked).toHaveBeenCalledTimes(2)
  })
  it('are the built-in ones when the database refuses, without asking again', async () => {
    asked.mockResolvedValue(new Response('no', { status: 503 }))
    expect((await readSiteTab()).title).toBe(DEFAULT_TAB_TITLE)
    expect(asked).toHaveBeenCalledTimes(1)
  })
  it.each([[], [{ tab: null, updated_at: null }], [{ tab: { title: '  ', icon: 5 }, updated_at: null }]])(
    'are the built-in ones when nothing was set: %j',
    async (...given) => {
      asked.mockImplementation(() => rows(...given))
      expect(await readSiteTab()).toEqual({ title: DEFAULT_TAB_TITLE, icon: '', version: '0' })
    },
  )
})

describe('uploaded icons', () => {
  const dark = `data:image/png;base64,${Buffer.from('dark').toString('base64')}`
  const light = `data:image/webp;base64,${Buffer.from('light').toString('base64')}`

  it('leave the built-in pictures when they cannot be read', async () => {
    asked.mockImplementation(closed)
    expect(await readOwnIconsCss()).toBe('')
    expect(await readOwnIcon('home', 'dark', '5')).toBeFalsy()
  })
  it('come in the version of the theme, the dark one when there is no light one', async () => {
    asked.mockImplementation(() => rows({ dark, light }))
    expect(await readOwnIcon('home', 'light', '5')).toEqual({ type: 'image/webp', bytes: Buffer.from('light') })
    asked.mockImplementation(() => rows({ dark, light: null }))
    expect(await readOwnIcon('home', 'light', '5')).toEqual({ type: 'image/png', bytes: Buffer.from('dark') })
  })
  it('are not asked for under a name or version that cannot be one', async () => {
    expect(await readOwnIcon('../x', 'dark', '5')).toBeNull()
    expect(await readOwnIcon('home', 'dark', 'now')).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })
})
