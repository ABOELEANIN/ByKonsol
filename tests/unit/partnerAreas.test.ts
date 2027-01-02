// @vitest-environment jsdom
// The sign behind the name of an external organization of the own country: (MNLD), (FZN), (EZN), on every screen (docs/adr/0069).
import { act, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { paperHtml } from '@/features/documents/lib/paper'
import PartnerArea from '@/features/partners/components/routes/PartnerArea'
import type { PartnerModel } from '@/features/partners/components/usePartner'
import AutoTranslate from '@/infra/i18n/AutoTranslate'
import { partyAreasChanged, setPartyAreas, withAreas, withoutAreas } from '@/infra/i18n/partnerAreas'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

vi.mock('@/infra/i18n/name-source', () => ({ SB_URL: 'https://db.example', SB_KEY: 'public' }))
vi.mock('@/infra/i18n/dict', () => ({ loadBuiltinDict: async () => ({ 'Remove {a}': 'Quitar {a}' }) }))
vi.mock('@/infra/supabase/client', () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: 'key' } } }) },
    rpc: async () => ({ data: null, error: null }), // the sites have their own test (placesAndPermits)
  }),
}))

const AREAS = [
  { name: 'Delta', area: 'FREE_ZONE' },
  { name: 'Delta Road', area: 'DOMESTIC' },
  { name: 'Hangers (Free Zone)', area: 'FREE_ZONE' },
  { name: 'Sokhna Fabrics', area: 'ECONOMIC_ZONE' },
  { name: 'Sokhna Fabrics (Economic Zone)', area: 'ECONOMIC_ZONE' },
  { name: 'نسيج الدلتا', area: 'DOMESTIC' },
  { name: 'شماعات بورسعيد (منطقة حرة)', area: 'FREE_ZONE' },
]
const settled = () => act(async () => void (await new Promise(done => setTimeout(done, 5))))
let rows: unknown
beforeEach(() => {
  rows = AREAS
  document.cookie = 'sb-auth-token=1'
  vi.stubGlobal('fetch', async (url: string) =>
    url.includes('fn_party_areas') ? new Response(JSON.stringify(rows)) : new Response('[]'),
  )
})
afterEach(() => {
  setPartyAreas([])
  vi.unstubAllGlobals()
})

it('puts the sign behind the name, once, and takes it away for a paper', () => {
  setPartyAreas(AREAS)
  const both: [string, string][] = [
    ['Delta', 'Delta (FZN)'],
    ['Delta Road · Cairo', 'Delta Road (MNLD) · Cairo'],
    ['From Delta to DELTA ROAD.', 'From Delta (FZN) to DELTA ROAD (MNLD).'],
    ['Hangers (Free Zone)', 'Hangers (FZN)'],
    ['Sokhna Fabrics (Economic Zone)', 'Sokhna Fabrics (EZN)'],
    ['نسيج الدلتا', 'نسيج الدلتا (MNLD)'],
    ['شماعات بورسعيد (منطقة حرة)', 'شماعات بورسعيد (FZN)'],
  ]
  for (const [plain, signed] of both) {
    expect(withAreas(plain)).toBe(signed)
    expect(withAreas(signed)).toBe(signed)
    expect(withoutAreas(signed)).toBe(plain)
  }
  for (const other of ['Deltas', 'NileDelta', 'info@delta', 'Save']) expect(withAreas(other)).toBe(other)
  const at = document.createElement('div')
  at.innerHTML = '<p>Hangers (FZN)</p>'
  expect(paperHtml(at.firstChild!)).toBe('<p>Hangers (Free Zone)</p>')
})

it('a logistics service provider and an organization abroad say so, also both (docs/adr/0106)', () => {
  setPartyAreas([
    { name: 'Two Seas', area: 'LSP' },
    { name: 'Two Seas', area: 'FOREIGN' },
    { name: 'Lotus (Free Zone)', area: 'LSP' },
    { name: 'Lotus (Free Zone)', area: 'FREE_ZONE' },
    { name: 'Gulf Yarn (Free Zone)', area: 'FOREIGN' },
  ])
  const both: [string, string][] = [
    ['From TWO SEAS to Lotus (Free Zone).', 'From TWO SEAS (LSP) (FRG) to Lotus (LSP) (FZN).'],
    ['Gulf Yarn (Free Zone)', 'Gulf Yarn (Free Zone) (FRG)'],
  ]
  for (const [plain, signed] of both) {
    expect(withAreas(plain)).toBe(signed)
    expect(withAreas(signed)).toBe(signed)
    expect(withoutAreas(signed)).toBe(plain)
  }
})

it('without names nothing changes, and an area nobody knows is left out', () => {
  expect([withAreas('Delta'), withoutAreas('Delta (FZN)')]).toEqual(['Delta', 'Delta (FZN)'])
  setPartyAreas([{ name: 'Delta', area: 'MOON' }])
  expect(withAreas('Delta')).toBe('Delta')
})

it('signs every text of a screen, also data, but no field; and follows a change', async () => {
  const page = document.body.appendChild(document.createElement('main'))
  page.innerHTML = `<b translate="no">Delta</b><i>Remove Delta Road</i><code>Delta</code><u title="Delta">x</u><input value="Delta">`
  const said = (what: string) => page.querySelector(what)?.textContent
  const part = await partOf(AutoTranslate, { locale: 'es' })
  await settled()
  expect([said('b'), said('i'), said('code')]).toEqual(['Delta (FZN)', 'Quitar Delta Road (MNLD)', 'Delta'])
  expect(page.querySelector('u')?.title).toBe('Delta (FZN)')
  expect(page.querySelector('input')?.value).toBe('Delta')

  rows = [{ name: 'Delta', area: 'ECONOMIC_ZONE' }]
  partyAreasChanged()
  await settled()
  expect([said('b'), said('i')]).toEqual(['Delta (EZN)', 'Quitar Delta (EZN) Road'])
  rows = { message: 'refused' }
  partyAreasChanged()
  await settled()
  expect(said('b')).toBe('Delta (EZN)')

  await part.leave()
  expect([said('b'), said('i')]).toEqual(['Delta', 'Remove Delta Road'])
  page.remove()
})

const opened = async (answer: unknown) => {
  const server = fakeDb({ 'rpc.fn_party_area': answer, 'rpc.fn_party_area_save': null })
  function Window() {
    const [d, setD] = useState({ relationship: { id: 'rel1' } })
    const run = async (fn: () => PromiseLike<{ error: unknown }>) => {
      const { error } = await fn()
      if (!error) setD({ ...d })
      return !error
    }
    return PartnerArea({ m: { d, run, busy: false, supabase: server.db } as unknown as PartnerModel })
  }
  return { server, page: await partOf<object>(Window, {}) }
}

it('the area is chosen in the window of the organization', async () => {
  const told = vi.fn()
  window.addEventListener('byk-party-areas', told)
  const { server, page } = await opened({ may: true, area: null })
  expect(page.text()).toContain('Not chosen yet')
  await page.type('FREE_ZONE', 'select')
  expect(page.button('SAVE')?.disabled).toBe(true) // a zone has a name
  await page.type('Suez', 'input')
  await page.press('SAVE')
  expect(server.last('rpc.fn_party_area_save', 'call')).toEqual({ p_rel: 'rel1', p_area: 'FREE_ZONE', p_zone: 'Suez' })
  expect(told).toHaveBeenCalledTimes(1)
  await page.leave()
})

it('who may only look reads it, and one of another country has none', async () => {
  const looks = await opened({ may: false, area: 'DOMESTIC' })
  expect(looks.page.text()).toContain('MAINLAND')
  expect(looks.page.at.querySelector('select')).toBeNull()
  await looks.page.leave()
  const abroad = await opened(null)
  expect(abroad.page.text()).toBe('')
  await abroad.page.leave()
  const refused = await opened({ error: { message: 'Not allowed' } })
  expect(refused.page.text()).toContain('Not allowed')
  await refused.page.leave()
})
