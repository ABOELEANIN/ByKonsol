// @vitest-environment jsdom
// The frame of a generated document: header, footer, stamp, watermark and page margins (src/features/documents/lib/doc-letterhead.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import {
  currentUserName,
  paperPx,
  printHtml,
  renderDocument,
  resolveDocSettings,
  type DocSettings,
} from '@/features/documents/lib/doc-letterhead'
import { fakeDb } from './support/fakeDb'

const PIC = 'data:image/png;base64,AAAA'
/** The document as a browser reads it, and its text. */
const drawn = (s: DocSettings | null, more: object = {}) => {
  const html = renderDocument(s, { bodyHtml: '<p>Body</p>', printedOn: '1 Jan', ...more })
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return { html, doc, at: (css: string) => doc.querySelector(css) }
}

describe('a document', () => {
  it('without settings: A4, no header or footer, page number and print date', () => {
    const { html, at } = drawn(null, { title: 'Packing <list>', pages: 3, printedBy: 'Mona' })
    expect(html).toContain('@page{size:A4 portrait;margin:0}')
    expect(at('h1')?.textContent).toBe('Packing <list>')
    expect(at('.hrow')).toBeNull()
    expect(at('.frow')).toBeNull()
    expect(at('.mbs')?.textContent).toBe('Printed by: MonaPage 1 of 3Printed: 1 Jan')
    expect(at('.doc p')?.textContent).toBe('Body')
  })

  it('shows what the organization wrote, and nothing in it runs', () => {
    const { at, doc } = drawn({
      header: { name: '<b>Nile</b>', name2: 'Mills', lines: 'Gate 4\n\n Giza ', logo: PIC, logo2: 'javascript:x' },
      footer: { left: 'Bank', center: 'Web', right: 'Tax', logo: 'https://nile.example/a.png?x="><script>' },
      accent: 'red;}</style>',
    })
    expect(at('.n1')?.textContent).toBe('<b>Nile</b>')
    expect([...doc.querySelectorAll('.ln div')].map(d => d.textContent)).toEqual(['Gate 4', 'Giza'])
    expect(doc.querySelectorAll('.lg')).toHaveLength(1) // the second is no picture
    expect([...doc.querySelectorAll('.fc')].map(d => d.textContent)).toEqual(['Bank', 'Web', 'Tax'])
    expect(doc.querySelectorAll('script')).toHaveLength(0)
    expect(at('style')?.textContent).toContain('color:#1E3A8A') // a colour that is none: the usual one
  })

  it('a name of a person cannot leave the page margin', () => {
    const { html, doc } = drawn({ dir: 'rtl' }, { printedBy: 'A"}</style><script>', lang: 'ar' })
    expect(html).toContain('content:"Printed by: A\\"}\\3C /style>\\3C script>"')
    expect(doc.querySelectorAll('script')).toHaveLength(0)
    expect(doc.documentElement.dir).toBe('rtl')
  })

  it.each([
    ['end', '.stend', '.stev'],
    ['every', '.stev', '.stend'],
  ] as const)('stamps at "%s"', (where, there, not) => {
    const stamp = {
      show: true,
      image: PIC,
      where,
      pos: 'center',
      caption: 'M. Adel',
      size: 999,
      font: 'Allura',
    } as const
    const { html, at } = drawn({ stamp })
    expect(at(there)?.getAttribute('style')).toContain('justify-content:center')
    expect(at(not)).toBeNull()
    expect(at('.stp img')?.getAttribute('style')).toContain('width:90mm') // the largest there is
    expect(at('.stc')?.textContent).toBe('M. Adel')
    expect(html).toContain('family=Allura')
  })

  it('has a watermark of words or of a picture', () => {
    const words = drawn({ watermark: { kind: 'text', text: 'DRAFT', color: 'url(x)' } }).at('.wm div')
    expect(words?.textContent).toBe('DRAFT')
    expect(words?.getAttribute('style')).toContain('color:#000;opacity:0.08')
    expect(
      drawn({ watermark: { kind: 'image', image: PIC } })
        .at('.wm img')
        ?.getAttribute('src'),
    ).toBe(PIC)
    expect(drawn({ watermark: { kind: 'image', image: 'x' } }).at('.wm')).toBeNull()
  })

  it('leaves the margin away when nothing stands in it, and names the paper as printers do', () => {
    const none = { pageNo: false, printDate: false, printedBy: false }
    const { html, at } = drawn({
      ...none,
      paper: 'Letter',
      orient: 'landscape',
      header: { name: 'N', layout: 'right' },
    })
    expect(html).toContain('@page{size:letter landscape;margin:0}')
    expect(html).not.toContain('@bottom')
    expect(at('.mbs')).toBeNull()
    expect(at('.hrow')?.className).toBe('hrow right')
    expect(paperPx('Letter', 'landscape')).toEqual([1056, 816])
    expect(paperPx()).toEqual([794, 1123])
  })

  it('prints the date of today with its time zone', () => {
    const { at } = drawn(null, { printedOn: undefined, lang: 'ar' })
    expect(at('.mbs')?.textContent).toMatch(/Printed: .*20\d\d.* \(.*UTC[+-]\d\d:\d\d\)$/)
  })

  it('a document type has its own paper and parts, the rest is of the organization', () => {
    const s: DocSettings = { paper: 'A4', header: { name: 'All' }, footer: { left: 'F' } }
    s.types = { invoice: { paper: 'A5', orient: '', header: { name: 'Own' } } }
    expect(resolveDocSettings(s, 'invoice')).toMatchObject({
      paper: 'A5',
      header: { name: 'Own' },
      footer: { left: 'F' },
    })
    expect(resolveDocSettings(s, 'other')).toEqual({ paper: 'A4', header: { name: 'All' }, footer: { left: 'F' } })
  })
})

describe('printing', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  /** The new tab, with these pictures still on their way */
  function tab(pictures: EventTarget[]) {
    const w = {
      focus: vi.fn(),
      print: vi.fn(),
      document: { open: vi.fn(), write: vi.fn(), close: vi.fn(), images: pictures },
    }
    vi.spyOn(window, 'open').mockReturnValue(w as object as Window)
    return w
  }
  const picture = () => Object.assign(new EventTarget(), { complete: false })

  it('waits for the pictures, also for one that does not come, and prints once', async () => {
    const [a, b] = [picture(), picture()]
    const w = tab([a, b])
    expect(printHtml('<p>')).toBe(true)
    a.dispatchEvent(new Event('load'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(w.print).not.toHaveBeenCalled()
    b.dispatchEvent(new Event('error'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(w.print).toHaveBeenCalledTimes(1)
  })
  it('prints at once without pictures, and says when the browser opens no tab', async () => {
    const w = tab([])
    printHtml('<p>')
    await vi.advanceTimersByTimeAsync(300)
    expect(w.print).toHaveBeenCalledTimes(1)
    vi.spyOn(window, 'open').mockReturnValue(null)
    expect(printHtml('<p>')).toBe(false)
  })
})

it('names the person who prints: full name, else user name, else e-mail', async () => {
  const name = (row: object | null, user: { id: string; email?: string } | null = { id: 'u', email: 'm@a.example' }) =>
    currentUserName(fakeDb({ users: row }, user).db as object as Db)
  expect(await name({ full_name: 'Mona Adel', username: 'mona' })).toBe('Mona Adel')
  expect(await name({ username: 'mona' })).toBe('mona')
  expect(await name(null)).toBe('m@a.example')
  expect(await name(null, null)).toBe('')
  expect(await currentUserName({} as Db)).toBe('')
})
