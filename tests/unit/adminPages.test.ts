// @vitest-environment jsdom
// TRANSLATION AUDIT, DATA QUALITY and API INTEGRATIONS as an administrator sees and uses them.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb, type Call } from './support/fakeDb'
import { partOf } from './support/part'

const { client, dict } = vi.hoisted(() => ({
  client: { db: {} as object },
  dict: { rows: {} as Record<string, string[]> },
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/infra/i18n/dict', async original => ({
  ...(await original<object>()),
  loadAllBuiltinRows: async () => dict.rows,
}))
import DataQualityClient from '@/features/admin/components/DataQualityClient'
import IntegrationsClient from '@/features/admin/components/IntegrationsClient'
import TranslationsClient from '@/features/admin/components/TranslationsClient'

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
const count = (fn: string) => server.calls.filter(c => c.on === `rpc.${fn}`).length
const open = async (part: Parameters<typeof partOf>[0], given: Record<string, unknown>) => {
  server = fakeDb(given)
  client.db = server.db
  page = await partOf(part, {})
  await page.unfold()
}
beforeEach(() => void (dict.rows = {}))
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the translation audit', () => {
  const PORT = {
    ...{ en: 'Port', kind: 'name', ar: 'ميناء', reviewed: true, reviewed_at: '2026-12-01', by_name: 'Mona' },
    ...{ last_error: 'too long' },
  }
  const list = (rows: unknown[]) => ({ 'rpc.fn_tr_audit_list12': { rows } })
  const row = (en: string) =>
    [...page.at.querySelectorAll('tbody tr')].find(tr => tr.querySelector('b')?.textContent === en)

  it('shows the texts of the database and of the app, and what is missing', async () => {
    dict.rows = { Save: ['حفظ', 'Kaydet'] }
    await open(TranslationsClient, list([PORT]))
    expect(row('Port')?.textContent).toMatch(/too long.*ميناء.*MISSING.*NAME.*REVIEWED.*Mona/)
    expect(row('Save')?.textContent).toMatch(/Kaydet.*BUILT IN.*NOT REVIEWED/)
    await page.press('AI ERRORS 1')
    expect(row('Save')).toBeUndefined()
    await page.press('ALL 2')
    await page.type('dict', '[aria-label=Type]')
    expect(row('Port')).toBeUndefined()
    await page.type('reviewed', '[aria-label=Status]')
    expect(page.text()).toContain('NO TRANSLATIONS MATCH')
  })

  it('a correction that is refused stays open, and saving it marks the text as reviewed', async () => {
    await open(TranslationsClient, { ...list([PORT]), 'rpc.fn_tr_audit_save12': NO })
    await page.press('EDIT')
    await page.type('مرفأ', 'textarea[dir=rtl]')
    await page.press('SAVE')
    expect(page.at.querySelector('textarea')?.value).toBe('مرفأ')
    server.answers['rpc.fn_tr_audit_save12'] = {}
    await page.press('SAVE')
    const sent = server.last('rpc.fn_tr_audit_save12', 'call')
    expect(sent).toMatchObject({ p_en: 'Port', p_reviewed: true, p_vals: { ar: 'مرفأ', tr: '' } })
    expect(page.at.querySelector('textarea')).toBeNull()
    await page.press('UNMARK')
    expect(server.last('rpc.fn_tr_audit_save12', 'call')).toMatchObject({ p_reviewed: false, p_vals: { ar: 'ميناء' } })
    await page.press('EDIT')
    await page.press('CANCEL')
    expect(page.at.querySelector('textarea')).toBeNull()
  })

  it('texts whose corrections cannot be read are not offered as if nobody had reviewed them', async () => {
    dict.rows = { Port: ['ميناء'] }
    const all = Array.from({ length: 501 }, (_, i) => ({ ...PORT, en: `Text ${i}` }))
    const paged = (call: Call) => {
      const { p_offset } = call.value as { p_offset: number }
      return { rows: all.slice(p_offset, p_offset + 500) }
    }
    await open(TranslationsClient, {
      'rpc.fn_tr_audit_list12': (c: Call) => ((c.value as { p_offset: number }).p_offset ? NO : paged(c)),
    })
    expect(page.text()).toContain('Not allowed')
    expect(page.button('EDIT')).toBeUndefined()
    server.answers['rpc.fn_tr_audit_list12'] = paged
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('502 TEXTS · PAGE 1 OF 6')
    await page.press('NEXT')
    expect(page.text()).toContain('PAGE 2 OF 6')
    await page.press('PREVIOUS')
    // a later refusal says why and keeps the texts
    server.answers['rpc.fn_tr_audit_list12'] = NO
    await page.press('UNMARK')
    expect(page.text()).toContain('Not allowed')
    expect(page.text()).toContain('502 TEXTS')
  })
})

describe('data quality', () => {
  const rule = (name: string, score: number | null, prev_score: number | null) => ({
    ...{ measured_on: '2026-12-24', area: 'items', rule: name, total: 1200, passing: 900, score, prev_score },
  })

  it('says why there is no measurement, and shows the change since the last one', async () => {
    await open(DataQualityClient, { 'rpc.fn_data_quality_latest': NO })
    expect(page.text()).toContain('Not allowed')
    expect(page.at.querySelector('table')).toBeNull()
    server.answers['rpc.fn_data_quality_latest'] = [
      ...[rule('item_unit', 75, 80.5), rule('item_hs_code', 99, 98), rule('item_type', 60, 60)],
      ...[rule('item_name', null, 5), { ...rule('own_rule', 100, null), area: 'own_area' }],
    ]
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('MEASURED ON 2026-12-24')
    const last = [...page.at.querySelectorAll('tbody tr')].map(tr => tr.lastElementChild?.textContent)
    expect(last).toEqual(['-5.5', '+1', '—', '—', '—'])
    expect(page.text()).toContain('own_area')
  })

  it('says that nothing was measured yet', async () => {
    await open(DataQualityClient, { 'rpc.fn_data_quality_latest': [] })
    expect(page.text()).toContain('No measurement yet. It runs every night.')
  })
})

describe('the API integrations', () => {
  const SEA = {
    ...{ code: 'SEA', provider_name: 'Sea data', category: 'VESSEL', industry: 'MARITIME', health: 'UP' },
    ...{ free_access_status: 'FREE', commercial_use_allowed: 'YES', connector_key: 'sea', enabled: true },
  }
  const DETAIL = {
    ...{ ...SEA, description: 'Ships', provider_website: 'https://sea.example', license: 'CC0', status: 'ACTIVE' },
    ...{ status_note: 'slow', verification_status: 'VERIFIED', last_verified_at: null },
    credentials: [
      { name: 'key', env: 'SEA_KEY', status: 'CONFIGURED' },
      { name: 'id', env: 'SEA_ID', status: 'MISSING' },
    ],
    endpoints: ['OK', 'FAILING', 'UNKNOWN'].map((endpoint_status, i) => ({
      ...{ id: `${i}`, endpoint_name: `E${i}`, endpoint_status, http_method: 'GET', endpoint_url: '/x' },
      description: i ? null : 'All ships',
    })),
    jobs: [{ id: 'j1', job_key: 'sea.ships', sync_frequency: '1 hour', enabled: true }],
    usage_7d: { calls: 5, errors: 1, avg_ms: null, quota_remaining: null },
  }
  const MONITOR = {
    ...{ rows: { vessels: 4 }, database_bytes: 2097152, schema_bytes: 1048576 },
    jobs: [{ job_key: 'sea.ships', enabled: false, status: 'ERROR', error: 'timeout', attempts: 2 }],
    calls_24h: [{ code: 'SEA', calls: 9, errors: 1, avg_ms: 120 }],
  }
  const GIVEN = {
    ...{ 'rpc.fn_intel_providers': [SEA], 'rpc.fn_intel_provider': DETAIL, 'rpc.fn_intel_monitor': MONITOR },
    'rpc.fn_intel_all_get': true,
  }
  const routes = (body: object, status = 200) => {
    const asked = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }))
    vi.stubGlobal('fetch', asked)
    return asked
  }
  const details = () =>
    act(async () => {
      const at = [...page.at.querySelectorAll<HTMLElement>('td *')].find(e => e.textContent === 'Sea data')
      at?.click()
    })

  it('sources that cannot be read are not an empty list', async () => {
    await open(IntegrationsClient, { ...GIVEN, 'rpc.fn_intel_providers': NO, 'rpc.fn_intel_monitor': NO })
    expect(page.text()).not.toContain('NO PROVIDERS MATCH')
    server.answers['rpc.fn_intel_providers'] = [SEA]
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('Sea data')
    await page.press('MONITORING')
    expect(page.text()).not.toContain('LOADING…')
    server.answers['rpc.fn_intel_monitor'] = MONITOR
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('2.0 MB')
    expect(page.text()).toContain('timeout')
  })

  it('a source shows its links, keys, addresses and jobs, and can be tried and switched off', async () => {
    await open(IntegrationsClient, GIVEN)
    await details()
    for (const part of ['WEBSITE', 'SEA_KEY', 'MISSING', 'ENDPOINTS (3)', 'All ships', 'ACTIVE · slow'])
      expect(page.text()).toContain(part)
    expect(page.text()).toContain('5 calls · 1 errors · avg — ms · quota left not reported')
    const asked = routes({ ok: true, detail: 'fine' })
    await page.press('TEST CONNECTION')
    expect(asked.mock.lastCall?.[0]).toBe('/api/intel/test')
    expect(page.text()).toContain('SEA: fine')
    const before = count('fn_intel_provider')
    await page.press('SWITCH OFF')
    expect(JSON.parse(String(asked.mock.lastCall?.[1]?.body))).toMatchObject({ code: 'SEA', enabled: false })
    expect(count('fn_intel_provider')).toBe(before + 1)
    routes({ results: [{ ok: true, fetched: 3, inserted: 2, updated: 1 }] })
    await page.press('SYNC NOW')
    expect(page.text()).toContain('sea.ships: 3 fetched, 2 new, 1 updated')
  })

  it('a source without a connection has nothing to try or switch', async () => {
    const bare = { ...DETAIL, connector_key: null, credentials: [], endpoints: [], jobs: [], usage_7d: null }
    await open(IntegrationsClient, { ...GIVEN, 'rpc.fn_intel_provider': bare })
    await details()
    expect(page.text()).toContain('None recorded yet')
    expect(page.button('TEST CONNECTION')).toBeUndefined()
    expect(page.button('SWITCH OFF')).toBeUndefined()
  })
})
