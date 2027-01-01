// @vitest-environment jsdom
// Registering an organization: every refusal is told, what was typed stays, and each kind of account sees its own page.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import OnboardingClient from '@/features/signup/components/OnboardingClient'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('@/infra/i18n/client', () => ({ useLocale: () => 'en' }))

type Countries = Parameters<typeof OnboardingClient>[0]['countries']
const countries = [{ code: 'EG', name: 'Egypt', dial: '20', dial_code: '+20' }] as unknown as Countries
const person = {
  ...{ state: 'draft', full_name: 'Mona Adel', phone: '+201001234567', phone_country: 'EG', requested_role: 'LM' },
  ...{ email: 'mona@nile.example', organization_name: 'Nile Trading', country_code: 'EG', tax_id: '123456789' },
  ...{ legal_name: 'Nile Trading', city: 'Cairo', address: 'Street 1', org_type: 'TRD', website: '', modules: ['FIN'] },
  ...{ operating_regime: 'MNLD', zone_name: '', zone_licence_no: '', legal_structure: 'LLC', trade_capacities: 'ITR' },
}
let server: ReturnType<typeof fakeDb>
let routes: Record<string, unknown>
const page = { href: '' }

const lists = {
  types: [
    { code: 'TRD', name: 'Trading Company', capacities: ['ITR', 'ETP'] },
    { code: 'SRV', name: 'Service Provider Company', capacities: ['ISV'] },
  ],
  capacities: [
    { code: 'ITR', name: 'Import for Trading', way: 'IN', registers: ['IMPORTERS'] },
    { code: 'ISV', name: 'Import for Service Activities', way: 'IN', registers: [] },
    { code: 'ETP', name: 'Export of Third-Party Products', way: 'OUT', registers: ['EXPORTERS'] },
  ],
  structures: [{ code: 'LLC', name: 'Limited Liability Company', capital: true }],
}
beforeEach(() => {
  server = fakeDb({
    ...{ 'rpc.fn_signup_me': person, 'rpc.fn_signup_save': person, 'rpc.fn_company_lists': lists },
    'rpc.fn_module_levels': { CST: 'CORE', COO: 'CORE', TAD: 'OUTSIDE' },
  })
  backend.is = server.db
  routes = {}
  page.href = ''
  vi.stubGlobal('location', page)
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(routes[url] ?? { ok: false })))
})
afterEach(() => vi.unstubAllGlobals())

const opened = () => partOf(OnboardingClient, { countries })
const alert = (text: string) => expect.stringContaining(text)

it('says when the registration cannot be read', async () => {
  server.answers['rpc.fn_signup_me'] = { error: { message: 'Failed to fetch' } }
  const part = await opened()
  expect(part.text()).toEqual(alert('Something went wrong. Please try again'))
  expect(part.button('Sign out')).toBeDefined()
  await part.leave()
})

it('goes through the four steps; a refusal stays on its step', async () => {
  const part = await opened()
  server.answers['rpc.fn_signup_save'] = { error: { message: 'This phone number is used already' } }
  await part.press('Continue')
  expect(part.text()).toEqual(alert('This phone number is used already'))
  expect(part.at.querySelector('[aria-current=step]')?.textContent).toBe('You')

  server.answers['rpc.fn_signup_save'] = person
  await part.press('Continue')
  expect(part.at.querySelector('[aria-current=step]')?.textContent).toBe('Organization')
  server.answers['rpc.fn_signup_save'] = { ...person, tax_problems: ['MISSING'] }
  await part.press('Continue')
  expect(part.text()).toEqual(alert('Enter the organization Tax ID'))
  server.answers['rpc.fn_signup_save'] = { ...person, tax_problems: ['FORMAT'] }
  await part.press('Continue') // an odd number is shown once
  expect(part.at.querySelector('[aria-current=step]')?.textContent).toBe('Organization')
  await part.press('Continue') // and accepted when the person goes on
  expect(part.at.querySelector('[aria-current=step]')?.textContent).toBe('Modules required')
  await part.press('Back')
  expect(part.at.querySelector('[aria-current=step]')?.textContent).toBe('Organization')
  server.answers['rpc.fn_signup_save'] = person
  await part.press('Continue')
  await part.press('Continue')

  expect(part.text()).toEqual(alert('mona@nile.example'))
  await part.press('Create my organization')
  expect(part.text()).toEqual(alert('Please confirm that you may register this organization'))
  await part.press('I may register this organization')
  routes['/api/account/registration'] = { ok: false, error: 'An organization with this Tax ID exists' }
  await part.press('Create my organization')
  expect(part.text()).toEqual(alert('An organization with this Tax ID exists'))
  routes['/api/account/registration'] = { ok: true, me: { ...person, state: 'held' } }
  await part.press('Create my organization')
  expect(part.text()).toEqual(alert('We are checking your registration'))
  await part.leave()
})

it('a new organization opens its start page', async () => {
  const part = await opened()
  for (const _ of [1, 2, 3]) await part.press('Continue')
  await part.press('I may register this organization')
  routes['/api/account/registration'] = { ok: true, me: { ...person, state: 'member' } }
  await part.press('Create my organization')
  expect(page.href).toBe('/home')
  await part.leave()
})

it('somebody who has an account already goes to the sign-in, or reads why not', async () => {
  const part = await opened()
  await part.press('I already have a MyLogistics account')
  expect(part.text()).toEqual(alert('Something went wrong. Please try again'))
  expect(page.href).toBe('')
  routes['/api/account/not-mine'] = { ok: true }
  await part.press('I already have a MyLogistics account')
  expect(page.href).toBe('/login')
  await part.leave()
})

it.each([
  ['member', 'Your account is ready'],
  ['rejected', 'Your registration was not accepted'],
  ['held', 'We are checking your registration'],
  ['info', 'ByKONSOL needs a little more information'],
])('an account that is %s reads "%s"', async (state, title) => {
  server.answers['rpc.fn_signup_me'] = { ...person, state, reason: 'Send the register number' }
  const part = await opened()
  expect(part.text()).toEqual(alert(title))
  if (state === 'member') {
    await part.press('Open MyLogistics')
    expect(page.href).toBe('/home')
  }
  if (state === 'info' || state === 'rejected') expect(part.text()).toEqual(alert('Send the register number'))
  await part.leave()
})

it('the main business proposes the capacities, and the kind of company its modules', async () => {
  server.answers['rpc.fn_signup_me'] = {
    ...person,
    org_type: '',
    legal_structure: '',
    trade_capacities: '',
    modules: [],
  }
  const part = await opened()
  await part.press('Continue')
  await part.press('Continue')
  expect(part.text()).toEqual(alert('Choose the main business'))
  await part.type('SRV', 'select:has(option[value="SRV"])')
  expect(part.at.querySelectorAll('input[type=checkbox]:checked')).toHaveLength(1)
  await part.press('Import for Trading')
  await part.press('Continue')
  expect(part.text()).toEqual(alert('Choose the legal structure'))
  await part.type('LLC', 'select:has(option[value="LLC"])')
  const kept = { ...person, org_type: 'SRV', trade_capacities: 'ITR ISV', modules: [] }
  server.answers['rpc.fn_signup_save'] = kept
  await part.press('Continue')
  expect(server.last('rpc.fn_signup_save', 'call')).toMatchObject({
    p: { org_type: 'SRV', legal_structure: 'LLC', trade_capacities: 'ITR ISV' },
  })
  expect(server.last('rpc.fn_module_levels', 'call')).toEqual({ p_regime: 'MNLD', p_type: 'SRV' })
  expect(part.text()).toEqual(alert('Belongs to a company like yours'))
  await part.press('Continue')
  expect(server.last('rpc.fn_signup_save', 'call')).toMatchObject({ p: { modules: ['CST', 'COO'] } })
  await part.leave()
})
