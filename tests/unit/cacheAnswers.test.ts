// The lists kept in the browser answer like the database: the same rows in the same order, and never for another person.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { disk, fakeIndexedDb } from './support/fakeDisk'

const cur = (code: string, name: string, more = {}) => [code, { CUR_CODE: code, CUR_NAME: name, ...more }]
const item = (code: string, desc: string, status = 'ACTIVE', barcode = '') => [
  ...[code, desc, '', 'PCS', '', 'RAW', status, barcode],
  ...[{ fr: desc }, 'GOOD', false, false],
]
const KEPT: Record<string, unknown> = {
  'fn_cache_mdx:CUR': {
    key_col: 'CUR_CODE',
    rows: [
      cur('CHF', 'Swiss Franc'),
      cur('EGP', 'Egyptian Pound', { AREA: 'AFRICA' }),
      cur('EUR', 'Euro', { AREA: 'EUROPE' }),
      cur('USD', 'Euro-free Dollar', { AREA: 'AMERICA' }),
    ],
  },
  fn_master_uoms: [{ code: 'KG' }],
  fn_partner_list_v2: [{ name: 'Delta' }],
  fn_cache_items: {
    rows: [
      item('BOLT-20', 'Bolt long'),
      item('BOLT-1', 'Bolt', 'PHASE_OUT'),
      item('BOLT-10', 'Bolt mid'),
      item('NUT-1', 'Nut for bolt', 'ACTIVE', '4006381333931'),
    ],
  },
  fn_cache_ports: [
    ['EGALY', 'Alexandria', 'EG', 'Egypt', true, false, false],
    ['EGCAI', 'Cairo', 'EG', 'Egypt', false, true, false, 'CAI Cairo International'],
    ['ITALE', 'Alessandria', 'IT', 'Italy', false, false, false],
    ['USAXD', 'Alexandria Bay', 'US', 'United States', false, false, false],
  ],
  fn_cache_hs: [
    ['090111', 'Coffee, not roasted'],
    ['090121', 'Coffee, roasted'],
    ['730890', 'Structures of iron'],
  ],
}
const local = new Map<string, string>()
let uid: string | null
let settings: number
let asked: string[]
let menu: string
let down: boolean
let slow: Record<string, Promise<void>> // answers that are given only later, with what was true when they were asked

async function open(who: Record<string, unknown> = {}) {
  vi.resetModules()
  const v = { 'mdx:CUR': 1, 'mdx:CNT': 1, 'mdx:UOM': 1, 'mdx:INC': 1, 'mdx:UNL': 1, 'mdx:HSC': 1 }
  const given = async (fn: string, args?: Record<string, unknown>) => {
    if (fn === 'fn_cache_versions') {
      const me = { ctx: 'c', uid, tenant: 't', tenant_org: 'i', item_company: 'i', all: false }
      return { data: { ...me, v: { ...v, 'partners:t': 1, 'items:i': 1, settings }, ...who }, error: null }
    }
    const name = args?.p_code ? `${fn}:${args.p_code}` : fn
    asked.push(name)
    if (down) return { data: null, error: { message: 'no connection' } }
    const was = menu
    await slow[name]
    if (fn === 'fn_nav_menu_get') return { data: was, error: null }
    return { data: KEPT[name] ?? KEPT[fn] ?? 'from the database', error: null }
  }
  const client = {
    auth: { getSession: async () => ({ data: { session: uid ? { user: { id: uid } } : null } }) },
    // like the real client: something to wait for, that is not a Promise itself
    rpc: (fn: string, args?: Record<string, unknown>) => {
      const answer = given(fn, args)
      return { then: answer.then.bind(answer) }
    },
  }
  const cache = await import('@/infra/cache/bcache')
  const db = cache.wrapClient(client)
  await cache.sync(true)
  await vi.waitFor(() => expect([...(disk.get('byk-cache')?.keys() ?? [])]).toContain('hs'))
  asked = []
  const ask = async <T = Record<string, unknown>[]>(fn: string, args?: Record<string, unknown>) =>
    (await db.rpc(fn, args)).data as T
  return { ask, cache }
}

beforeEach(() => {
  disk.clear()
  local.clear()
  ;[uid, settings, asked, menu, down, slow] = ['u', 1, [], 'menu 1', false, {}]
  vi.stubGlobal('window', {})
  vi.stubGlobal('indexedDB', fakeIndexedDb())
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => local.get(k) ?? null,
    setItem: (k: string, value: string) => void local.set(k, value),
    removeItem: (k: string) => void local.delete(k),
  })
})

describe('lists answered in the browser', () => {
  it('a Master Data list: the code first, then names that start with the words, a filter, one key', async () => {
    const { ask } = await open()
    const codes = async (args: object) =>
      (await ask<{ row_key: string }[]>('mdx_lookup', { p_code: 'cur', ...args })).map(r => r.row_key)
    expect(await codes({})).toEqual(['CHF', 'EGP', 'EUR', 'USD'])
    expect(await codes({ p_q: ' eur ' })).toEqual(['EUR', 'USD'])
    expect(await codes({ p_q: 'africa' })).toEqual(['EGP'])
    expect(await codes({ p_filter_col: 'AREA', p_filter_val: 'EUROPE' })).toEqual(['EUR'])
    expect(await codes({ p_key: 'USD' })).toEqual(['USD'])
    expect(await codes({ p_limit: 2 })).toEqual(['CHF', 'EGP'])
    expect(asked).toEqual([])
  })
  it('what the kept lists cannot know is asked of the database', async () => {
    const { ask } = await open()
    await ask('mdx_lookup', { p_code: 'MOT' })
    await ask('mdx_lookup', { p_code: 'CUR', p_once: 'AREA' })
    await ask('fn_hs_search', { p_q: 'café' })
    await ask('fn_order_item_search', { p_tenant: 'another', p_q: 'bolt' })
    await ask('fn_partner_list_v2', { p_company: 'another' })
    expect(asked).toEqual([
      ...['mdx_lookup:MOT', 'mdx_lookup:CUR', 'fn_hs_search', 'fn_order_item_search', 'fn_partner_list_v2'],
    ])
  })
  it('goods: the same code first, then active ones by code; a whole barcode; nothing without words', async () => {
    const { ask } = await open()
    const codes = async (fn: string, p_q: string) => (await ask(fn, { p_tenant: 't', p_q })).map(r => r.item_code)
    expect(await codes('fn_order_item_search', 'bolt-1')).toEqual(['BOLT-1', 'BOLT-10'])
    expect(await codes('fn_bom_item_search', 'bolt')).toEqual(['BOLT-10', 'BOLT-20', 'BOLT-1', 'NUT-1'])
    expect(await codes('fn_order_item_search', '4006381333931')).toEqual(['NUT-1'])
    expect(await codes('fn_order_item_search', '400638')).toEqual([])
    expect(await codes('fn_order_item_search', '  ')).toEqual([])
    expect((await ask('fn_order_item_search', { p_q: 'BOLT-1' }))[0]).toMatchObject({ exact: true, base_uom: 'PCS' })
  })
  it('ports: by code, name, country or airport; ports with a harbour before towns', async () => {
    const { ask } = await open()
    const codes = async (p_q: string) => (await ask('fn_unlocode_search', { p_q })).map(r => r.code)
    expect(await codes('alex')).toEqual(['EGALY', 'USAXD'])
    expect(await codes('egypt')).toEqual(['EGALY', 'EGCAI'])
    expect(await codes('cairo inter')).toEqual(['EGCAI'])
    expect(await codes('a')).toEqual([])
    expect(asked).toEqual([])
  })
  it('the short lists as they are, and a question that they do not answer goes to the database', async () => {
    const { ask } = await open()
    expect(await ask('fn_master_uoms')).toEqual([{ code: 'KG' }])
    expect(await ask('fn_master_uoms', { p_q: null })).toEqual([{ code: 'KG' }])
    expect(await ask('fn_partner_list_v2', { p_company: 't' })).toEqual([{ name: 'Delta' }])
    expect(asked).toEqual([])
    await ask('fn_master_uoms', { p_q: 'k' })
    await ask('fn_master_incoterms', { p_q: 'k' })
    await ask('fn_bom_item_search', { p_tenant: 'another', p_q: 'bolt' })
    await ask('mdx_lookup')
    expect(asked).toEqual(['fn_master_uoms', 'fn_master_incoterms', 'fn_bom_item_search', 'mdx_lookup'])
    expect(await ask('fn_hs_search')).toEqual([])
    expect(await ask('fn_unlocode_search')).toEqual([])
    expect(await ask('fn_order_item_search', { p_q: 'bolt', p_limit: 'x' })).not.toEqual([])
  })
  it('words inside any value of a row are found the way the database finds them', async () => {
    const kept = KEPT['fn_cache_mdx:CUR'] as { rows: unknown[] }
    const odd = cur('XAA', 'Odd', { NOTE: { long: [1, null], a: true }, NONE: null })
    KEPT['fn_cache_mdx:CUR'] = { ...kept, rows: [...kept.rows, odd] }
    const { ask } = await open()
    const codes = async (args: object) =>
      (await ask<{ row_key: string }[]>('mdx_lookup', { p_code: 'CUR', ...args })).map(r => r.row_key)
    expect(await codes({ p_q: '"long": [1, null]' })).toEqual(['XAA'])
    expect(await codes({ p_filter_col: 'NOTE', p_filter_val: '{"a": true, "long": [1, null]}' })).toEqual(['XAA'])
    expect(await codes({ p_filter_col: 'NONE', p_filter_val: 'x' })).toEqual([])
    KEPT['fn_cache_mdx:CUR'] = kept
  })
  it('a retired code is not offered, and still found by its key', async () => {
    const kept = KEPT['fn_cache_mdx:CUR'] as { rows: unknown[] }
    KEPT['fn_cache_mdx:CUR'] = { ...kept, rows: [...kept.rows, cur('XAD', 'Retired', { ACTIVE: 'N' })] }
    const { ask } = await open()
    const codes = async (args: object) =>
      (await ask<{ row_key: string }[]>('mdx_lookup', { p_code: 'CUR', ...args })).map(r => r.row_key)
    expect(await codes({ p_q: 'xad' })).toEqual([])
    expect(await codes({ p_key: 'XAD' })).toEqual(['XAD'])
    KEPT['fn_cache_mdx:CUR'] = kept
  })
  it('HS codes: by the first digits, with or without points, or by a word', async () => {
    const { ask } = await open()
    const codes = async (p_q: string) => (await ask('fn_hs_search', { p_q })).map(r => r.code)
    expect(await codes('09.01')).toEqual(['090111', '090121'])
    expect(await codes('IRON')).toEqual(['730890'])
    expect(await codes('99')).toEqual([])
    expect(asked).toEqual([])
  })
})

describe('answers that belong to a person', () => {
  it('the menu is shown at once from the kept copy, and the new one from the next page on', async () => {
    const first = await open()
    expect(await first.ask('fn_nav_menu_get')).toBe('menu 1')
    ;[menu, settings] = ['menu 2', 2]
    const next = await open()
    expect(await next.ask('fn_nav_menu_get')).toBe('menu 1')
    await vi.waitFor(() => expect(asked).toEqual(['fn_nav_menu_get']))
    await vi.waitFor(async () => expect(await next.ask('fn_nav_menu_get')).toBe('menu 2'))
  })
  it.each(['before', 'during'])('an old menu asked for %s a change is not kept after it', async when => {
    const { ask } = await open()
    let answer = () => {}
    const old = () => {
      slow.fn_nav_menu_get = new Promise(done => (answer = done))
      const given = ask('fn_nav_menu_get')
      return vi.waitFor(() => expect(asked).toContain('fn_nav_menu_get')).then(() => given)
    }
    let saved = () => {}
    slow.fn_feature_save = new Promise(done => (saved = done))
    const early = when === 'before' ? old() : null
    if (early) await vi.waitFor(() => expect(asked).toContain('fn_nav_menu_get'))
    const change = ask('fn_feature_save')
    const late = early ?? old()
    await vi.waitFor(() => expect(asked).toHaveLength(2))
    if (when === 'during') {
      answer()
      expect(await late).toBe('menu 1')
    }
    menu = 'menu 2'
    saved()
    await change
    slow = {}
    if (when === 'before') {
      answer()
      expect(await late).toBe('menu 1')
    }
    expect(await ask('fn_nav_menu_get')).toBe('menu 2')
    expect(await (await open()).ask('fn_nav_menu_get')).toBe('menu 2')
  })
  it('the kept menu of one person is never shown to the next', async () => {
    const first = await open()
    await first.ask('fn_nav_menu_get')
    ;[uid, menu] = ['somebody else', 'menu of somebody else']
    const next = await open()
    expect(await next.ask('fn_nav_menu_get')).toBe('menu of somebody else')
  })
  it('"who am I" is asked once for a whole page, again after a change, and a failure is not kept', async () => {
    const { ask } = await open()
    await Promise.all([ask('fn_session_policy'), ask('fn_session_policy')])
    expect(asked).toEqual(['fn_session_policy'])
    await ask('fn_act_as_start')
    await ask('fn_session_policy')
    expect(asked).toEqual(['fn_session_policy', 'fn_act_as_start', 'fn_session_policy'])
    down = true
    await ask('fn_my_profile')
    down = false
    expect(await ask('fn_my_profile')).toBe('from the database')
  })
  it('a page that is signed out does not keep a session alive, and is told to leave', async () => {
    const { ask } = await open()
    uid = null
    expect(await ask('fn_session_touch')).toEqual({ ok: false, reason: 'signed_out' })
    expect(asked).toEqual([])
    uid = 'u'
    await ask('fn_session_touch')
    expect(asked).toEqual(['fn_session_touch'])
  })
})
