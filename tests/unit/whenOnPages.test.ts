// @vitest-environment jsdom
// Pages made on the server, and the card TIME ZONE of ALL SETTINGS.
import { afterEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { readMyZone } from '@/features/account/zone'
import { TimeZoneSettings } from '@/features/account/settings'
import { PhaseList } from '@/features/shipments/components/detail/PhaseList'
import type { Db } from '@/infra/supabase/types'
import { setZone } from '@/shared/lib/when'
import { zoneNow } from '@/shared/lib/zones'
import { TimeZone, When } from '@/shared/ui/TimeZone'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

let server: ReturnType<typeof fakeDb>
vi.mock('@/infra/supabase/client', () => ({ createClient: () => server.db }))
vi.mock('next/navigation', async original => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
afterEach(() => setZone(null))

it('a date of a page made on the server comes in the browser, in the zone of the person', async () => {
  expect(renderToStaticMarkup(createElement(When, { at: '2026-12-30T23:30:00Z' }))).toBe('')
  await partOf(TimeZone, { zone: 'America/New_York', office: null })
  expect(zoneNow()).toBe('America/New_York')
  const at = '2026-12-30T23:30:00Z'
  expect((await partOf(When, { at, day: true, lang: 'en-GB' })).text()).toBe('30/12/2026')
  expect((await partOf(When, { at: null })).text()).toBe('—')
  const m = { id: 's', reference: null, color: '#fff', canSkip: true, tools: [], created: at }
  expect((await partOf(PhaseList, { steps: [], m } as never)).text()).toMatch(/THE TRIGGER.*30 Dec 2026/)
})

it('the frame asks for the zone; no answer leaves the zone of the device', async () => {
  server = fakeDb({ 'rpc.fn_my_time_zone': { own: null, country: 'Asia/Dubai' } })
  expect(await readMyZone(server.db as unknown as Db)).toEqual({ zone: 'Asia/Dubai', office: 'Asia/Dubai' })
  server = fakeDb({ 'rpc.fn_my_time_zone': { error: { message: 'away' } } })
  expect(await readMyZone(server.db as unknown as Db)).toEqual({ zone: null, office: null })
})

it('the card shows the zone of the country until one is chosen, and saves the choice', async () => {
  server = fakeDb({
    'rpc.fn_my_time_zone': { own: null, country: 'Africa/Cairo' },
    'rpc.fn_my_time_zone_set': { ok: false, reason: 'This time zone is not known' },
  })
  const page = await partOf(TimeZoneSettings, {})
  await page.unfold()
  const box = page.at.querySelector('select')!
  expect([box.value, box.options[0].text]).toEqual(['', "Same as my organization's country (Africa/Cairo)"])
  expect(page.button('SAVE TIME ZONE')?.disabled).toBe(true)
  await page.type('Asia/Tokyo', 'select')
  await page.press('SAVE TIME ZONE')
  expect(server.calls.at(-1)).toMatchObject({ value: { p_zone: 'Asia/Tokyo' } })
  expect(page.text()).toContain('This time zone is not known')
})

it('says it when the zone cannot be read', async () => {
  server = fakeDb({ 'rpc.fn_my_time_zone': { error: { message: 'away' } } })
  const page = await partOf(TimeZoneSettings, {})
  await page.unfold()
  expect(page.at.querySelector('[role="alert"]')).not.toBeNull()
})
