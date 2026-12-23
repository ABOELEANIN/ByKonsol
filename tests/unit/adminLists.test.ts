// The SESSIONS screen and the TRANSLATION AUDIT: who and what is shown, in which words, and on which page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ago,
  browserName,
  reasonWord,
  roleWord,
  shownUsers,
  totalsOf,
  type SessionUser,
} from '@/features/admin/lib/sessions'
import {
  LANGS,
  countStatuses,
  filterRows,
  mergeRows,
  pageOf,
  wordsOf,
  type TrRow,
} from '@/features/admin/lib/translations'

describe('sessions', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-23T10:00:00Z') }))
  afterEach(() => vi.useRealTimers())
  it.each([
    [null, '—'],
    ['2026-12-23T10:00:20Z', 'NOW'],
    ['2026-12-23T09:59:40Z', 'NOW'],
    ['2026-12-23T09:59:00Z', '1 MIN'],
    ['2026-12-23T09:01:00Z', '59 MIN'],
    ['2026-12-23T09:00:00Z', '1 H'],
    ['2026-12-21T10:00:00Z', '2 D'],
  ])('%s is %s ago', (at, words) => expect(ago(at)).toBe(words))
  it.each([
    ['Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537 Edg/120', 'Edge · Windows'],
    ['Mozilla/5.0 (Macintosh) Chrome/120 Safari/537 OPR/90', 'Opera · macOS'],
    ['Mozilla/5.0 (Linux; Android 14) Chrome/120 Safari/537', 'Chrome · Android'],
    ['Mozilla/5.0 (iPhone; like Mac OS X) Version/17 Safari/604', 'Safari · iOS'],
    ['Mozilla/5.0 (X11; Linux) Firefox/121', 'Firefox · Linux'],
    ['curl/8', 'curl/8'],
    ['x'.repeat(50), 'x'.repeat(40)],
    [null, '—'],
  ])('%s is %s', (ua, name) => expect(browserName(ua)).toBe(name))
  it('names roles and reasons, and shows the code of one that is not known', () => {
    expect([roleWord('stakeholder_user'), roleWord('new'), roleWord(null)]).toEqual(['INTERNAL USER', 'NEW', '—'])
    expect([reasonWord('limit'), reasonWord('password')]).toEqual(['TOO MANY SESSIONS', 'PASSWORD'])
  })
  const user = (full_name: string, mobile: number, browser: number, company = 'Nile'): SessionUser => ({
    ...{ user_id: full_name, full_name, username: null, email: null, portal_role: null, company, mobile, browser },
    ...{ signins: 0, last_seen: null, kicks_7d: 0, sessions: [] },
  })
  it('shows and counts the people', () => {
    const users = [user('Mona', 1, 2), user('Ali', 0, 0), user('Sara', 0, 1, 'Delta')]
    const names = (q: string, open: boolean) => shownUsers(users, q, open).map(u => u.full_name)
    expect(names('', true)).toEqual(['Mona', 'Sara'])
    expect(names('', false)).toEqual(['Mona', 'Ali', 'Sara'])
    expect(names(' DELTA ', false)).toEqual(['Sara'])
    expect(totalsOf(users)).toEqual({ users: 2, mobile: 1, browser: 3 })
  })
})

describe('translation audit', () => {
  const full = Object.fromEntries(LANGS.map(l => [l.k, `${l.k} word`]))
  const db: TrRow[] = [
    { en: 'Pen', kind: 'ui', ...full, ar: null, reviewed: true },
    { en: 'Zinc', kind: 'name', ...full, edited_at: '2026-12-01', last_error: 'too long' },
    { en: 'Apple', kind: 'name', ar: 'تفاح' },
  ]
  const all = mergeRows(db, { Pen: ['قلم', 'kalem', 'stylo', 'pluma', '笔'], Save: ['حفظ', undefined, 'x', 'y', 'z'] })
  it('puts names first, then screen texts, then what only the app holds', () => {
    expect(all.map(r => [r.en, r.kind])).toEqual([
      ['Apple', 'name'],
      ['Zinc', 'name'],
      ['Pen', 'ui'],
      ['Save', 'dict'],
    ])
  })
  it('the word of the database wins, the built-in one fills a gap', () => {
    expect(all[2]).toMatchObject({ ar: 'قلم', tr: 'tr word' })
    expect(all[3]).toMatchObject({ ar: 'حفظ', tr: null, virtual: true })
    expect(wordsOf(all[3]).tr).toBe('')
    expect(Object.keys(wordsOf())).toHaveLength(11)
  })
  it('counts and filters the states', () => {
    expect(countStatuses(all)).toEqual({ unreviewed: 3, reviewed: 1, edited: 1, missing: 2, error: 1 })
    const names = (f: Partial<Parameters<typeof filterRows>[1]>) =>
      filterRows(all, { words: '', kind: '', status: '', ...f }).map(r => r.en)
    expect(names({})).toHaveLength(4)
    expect(names({ status: 'missing' })).toEqual(['Apple', 'Save'])
    expect(names({ kind: 'name', status: 'edited' })).toEqual(['Zinc'])
    expect(names({ words: ' KO WORD ' })).toEqual(['Zinc', 'Pen'])
    expect(names({ words: 'تفاح' })).toEqual(['Apple'])
  })
  it('a page that is gone becomes the last one', () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ en: String(i), kind: 'ui' }))
    expect(pageOf(rows, 1)).toMatchObject({ page: 1, pages: 2, rows: [{ en: '100' }] })
    expect(pageOf(rows.slice(0, 100), 1)).toMatchObject({ page: 0, pages: 1 })
    expect(pageOf([], 3)).toEqual({ page: 0, pages: 1, rows: [] })
  })
})
