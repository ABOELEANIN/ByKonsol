// @vitest-environment jsdom
// The place of a site (docs/adr/0070): chosen from UN/LOCODE and locations, a new location, and the list of sites without one.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SitesWithoutPlace } from '@/features/master-data/components/SitesWithoutPlace'
import { SitePlace } from '@/shared/ui/SitePlace'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ usePathname: () => '/admin/locations' }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  vi.useFakeTimers()
  server = fakeDb({}, { id: 'me' })
  backend.is = server.db
})
afterEach(() => vi.useRealTimers())
const wait = () => act(() => vi.advanceTimersByTimeAsync(400))
type Part = { at: HTMLElement; type: (value: string, what: string) => Promise<void> }
const fill = async (part: Part, label: string, value: string) => {
  part.at.querySelectorAll('[data-at]').forEach(x => x.removeAttribute('data-at'))
  const field = [...part.at.querySelectorAll('[role=group] label, [role=group] div')].filter(
    x => x.textContent?.replace(/\W+$/, '') === label && !x.querySelector('input'),
  )[0]
  field.parentElement!.querySelector('input')!.setAttribute('data-at', '')
  await part.type(value, '[data-at]')
}
const SEARCH = '[placeholder^="UN/LOCODE"]'
const cairo = {
  place: 'UNL:EGCAI',
  code: 'EGCAI',
  name: 'Cairo',
  country: 'EG',
  country_name: 'Egypt',
  kind: 'UN/LOCODE',
}

it('a place is searched in the country of the site, and its code is shown without the sign of the database', async () => {
  const onChange = vi.fn()
  server.answers['rpc.fn_place_search'] = [cairo]
  const part = await partOf(SitePlace, { tenant: 'org', country: 'EG', value: '', onChange })
  await part.type('cairo', SEARCH)
  await wait()
  expect(server.last('rpc.fn_place_search', 'call')).toEqual({
    ...{ p_tenant: 'org', p_q: 'cairo', p_country: 'EG', p_limit: 20 },
  })
  const [option] = part.at.querySelectorAll<HTMLElement>('[role=option]')
  expect(option.textContent).toBe('EGCAICairo EgyptUN/LOCODE')
  await act(async () => option.click())
  expect(onChange).toHaveBeenCalledWith('UNL:EGCAI')
  await part.leave()
})

it('nothing found says what to do; half a country is no country', async () => {
  const part = await partOf(SitePlace, { tenant: null, country: 'E', value: '', onChange: vi.fn() })
  server.answers['rpc.fn_place_search'] = []
  await part.type('nowhere', SEARCH)
  await wait()
  expect(part.text()).toContain('No matching place')
  expect(server.last('rpc.fn_place_search', 'call')).toMatchObject({ p_country: undefined })
  await part.leave()
})

it('a new location: what is needed, a refusal, and then it is the place', async () => {
  const onChange = vi.fn()
  const part = await partOf(SitePlace, { tenant: 'org', country: 'EG', value: '', onChange })
  await part.press('+ NEW LOCATION')
  await part.press('CANCEL')
  await part.press('+ NEW LOCATION')
  expect(part.button('ADD LOCATION')?.disabled).toBe(true)
  await fill(part, 'LOCATION CODE', 'yard-1')
  await fill(part, 'NAME', 'Yard')
  await fill(part, 'CITY', 'Sadat')
  server.answers['rpc.fn_place_new'] = { error: { message: 'This location code already exists' } }
  await part.press('ADD LOCATION')
  expect(part.text()).toContain('This location code already exists')
  expect(onChange).not.toHaveBeenCalled()
  server.answers['rpc.fn_place_new'] = 'LOC:org:YARD-1'
  await part.press('ADD LOCATION')
  expect(server.last('rpc.fn_place_new', 'call')).toMatchObject({
    ...{ p_tenant: 'org', p: { code: 'YARD-1', name: 'Yard', city: 'Sadat', country: 'EG' } },
  })
  expect(onChange).toHaveBeenCalledWith('LOC:org:YARD-1')
  await part.leave()
})

const site = { kind: 'ORG', id: 's1', organization: 'Mill', site: 'Store', country: 'EG', city: 'Giza', address: null }
it('sites without a place: no card when there are none, else the list, and one leaves it', async () => {
  server.answers['rpc.fn_sites_without_place'] = { total: 0, rows: [] }
  const none = await partOf(SitesWithoutPlace, {})
  await wait()
  expect(none.text()).toBe('')
  await none.leave()

  server.answers['rpc.fn_sites_without_place'] = { total: 140, rows: [{ ...site, owner: 'org' }] }
  server.answers['rpc.fn_place_search'] = [cairo]
  const part = await partOf(SitesWithoutPlace, {})
  await wait()
  expect(part.text()).toContain('140')
  expect(part.text()).not.toContain('Mill') // closed at first
  await part.unfold()
  expect(part.text()).toContain('Only the first 100 are shown')
  await part.press('CHOOSE PLACE')
  expect(part.button('SAVE')?.disabled).toBe(true)
  await part.type('cairo', SEARCH)
  await wait()
  await act(async () => part.at.querySelector<HTMLElement>('[role=option]')!.click())
  server.answers['rpc.fn_site_place_save'] = { error: { message: 'This place is not in the list' } }
  await part.press('SAVE')
  expect(part.text()).toContain('This place is not in the list')
  server.answers['rpc.fn_site_place_save'] = null
  server.answers['rpc.fn_sites_without_place'] = { total: 0, rows: [] }
  await part.press('SAVE')
  await wait()
  expect(server.last('rpc.fn_site_place_save', 'call')).toEqual({ p_kind: 'ORG', p_id: 's1', p_place: 'UNL:EGCAI' })
  expect(part.text()).toBe('✓ Saved')
  await part.leave()
})
