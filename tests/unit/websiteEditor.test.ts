import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CONTENT } from '@/components/landing/content'
import { keepDraft, readDraft } from '@/features/platform/lib/pageDraft'
import * as p from '@/features/platform/lib/pageHistory'

const page = (email: string) => ({ ...DEFAULT_CONTENT, contact: { email } })

describe('the website editor', () => {
  it('goes back and forward, and a new change ends the way forward', () => {
    let h = p.startWith(page('1'))
    expect(p.undone(h)).toBe(h)
    expect(p.redone(h)).toBe(h)
    expect(p.changed(h, page('1'))).toBe(h)
    h = p.changed(p.changed(h, page('2')), page('3'))
    h = p.undone(h)
    expect(h.now.contact.email).toBe('2')
    expect(p.redone(h).now.contact.email).toBe('3')
    expect(p.redone(p.undone(h)).now.contact.email).toBe('2')
    h = p.changed(h, page('4'))
    expect(h.future).toEqual([])
    expect(h.past.map(x => x.contact.email)).toEqual(['1', '2'])
  })

  it('keeps the last 100 steps', () => {
    let h = p.startWith(page('0'))
    for (let i = 1; i <= 120; i++) h = p.changed(h, page(String(i)))
    expect(h.past).toHaveLength(100)
    expect(h.past[0].contact.email).toBe('20')
  })

  it('adds a section before the closing call to action, and a closing one at the end', () => {
    const types = (x: typeof DEFAULT_CONTENT) => x.sections.map(s => s.type)
    const before = types(DEFAULT_CONTENT)
    const { page: more, id } = p.withSection(DEFAULT_CONTENT, 'zones')
    const at = more.sections.findIndex(s => s.id === id)
    expect(more.sections).toHaveLength(before.length + 1)
    if (before.includes('cta')) expect(types(more)[at + 1]).toBe('cta')
    expect(p.withSection(DEFAULT_CONTENT, 'cta').page.sections.at(-1)?.type).toBe('cta')
    expect(types(p.withSection({ ...DEFAULT_CONTENT, sections: [] }, 'zones').page)).toEqual(['zones'])
    expect(types(DEFAULT_CONTENT)).toEqual(before)
  })

  it('knows where a button leads', () => {
    expect(['/login', 'mailto:a@example.com', '#flows', 'https://example.com'].map(p.linkKind)).toEqual([
      ...['login', 'email', 'section', 'web'],
    ])
    const to = { email: 'a@example.com', section: 'flows', web: ' https://example.com ' }
    expect(p.linkHref('login', to)).toBe('/login')
    expect(p.linkHref('email', to)).toMatch(/^mailto:a@example\.com\?subject=/)
    expect(p.linkHref('section', to)).toBe('#flows')
    expect(p.linkHref('web', to)).toBe('https://example.com')
    expect(['https://', 'example.com', ' https://example.com', '/login'].map(p.webAddress)).toEqual([
      ...[false, false, true, true],
    ])
  })
})

describe('the draft in the browser', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('comes back for its own published version only', () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => kept.set(k, v),
      removeItem: (k: string) => kept.delete(k),
    })
    expect(readDraft('v1')).toEqual({ other: false })
    keepDraft('v1', page('1'))
    expect(readDraft('v1')).toMatchObject({ page: { contact: { email: '1' } }, other: false })
    expect(readDraft('v2')).toEqual({ other: true })
    keepDraft('v1', null)
    expect(kept.size).toBe(0)
  })
  it('a browser without storage is no error', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(readDraft('v1')).toEqual({ other: false })
    expect(() => keepDraft('v1', page('1'))).not.toThrow()
  })
})
