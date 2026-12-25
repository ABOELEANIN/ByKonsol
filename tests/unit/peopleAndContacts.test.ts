// @vitest-environment jsdom
// The people of an organization with its functions, and the contacts of an external organization.
import { act, createElement } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import CompanyPeople from '@/features/company/components/CompanyPeople'
import { PartnerContacts } from '@/features/partners/components/PartnerContacts'
import { usePartner, type PartnerProps } from '@/features/partners/components/usePartner'

let server: ReturnType<typeof fakeDb>
let part: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
beforeEach(() => void vi.restoreAllMocks())
afterEach(() => part.leave())

const person = (id: string, more = {}) => ({
  id,
  full_name: id,
  username: id.toLowerCase(),
  email: `${id}@example.com`,
  portal_role: 'stakeholder_user',
  manager_id: null,
  function_ids: [],
  is_active: true,
  is_protected: false,
  removed_at: null,
  ...more,
})
async function people(given: Record<string, unknown> = {}) {
  server = fakeDb({
    users: [
      person('Zoe', { function_ids: ['f1'] }),
      person('Adam', { manager_id: 'Zoe', is_active: false }),
      person('Gone', { removed_at: '2026-12-01' }),
    ],
    departments: [{ id: 'd1', name: 'Imports' }],
    functions: [
      { id: 'f1', name: 'Inbound' },
      { id: 'f2', name: 'Payable' },
    ],
    ...given,
  })
  client.db = server.db
  part = await partOf(CompanyPeople, {
    companyId: 'nile',
    companyType: 'customer' as const,
    viewerRole: 'super_admin' as const,
    viewerId: 'me',
  })
  await part.unfold()
}
const names = () =>
  [...part.at.querySelectorAll('table')[0].querySelectorAll('tbody tr')].map(r => r.children[0].textContent)

it('lists the people by name, turns the order around, and shows who was removed when asked', async () => {
  await people()
  expect(part.text()).toContain('PEOPLE · 2')
  expect(names()).toEqual(['Adam', 'Zoe'])
  const heading = (name: string) => part.at.querySelector<HTMLElement>(`[title="Sort by ${name}"]`)?.textContent || ''
  await part.press(heading('name'))
  expect(names()).toEqual(['Zoe', 'Adam'])
  await part.press(heading('status'))
  expect(names()).toEqual(['Zoe', 'Adam'])
  await part.press('SHOW REMOVED (1)')
  expect(names()).toEqual(['Zoe', 'Adam', 'Gone'])
})

it('a list that cannot be read is not called empty', async () => {
  await people({ departments: NO })
  expect(part.text()).not.toContain('NO ACTIVE USERS YET')
  expect(part.text()).not.toContain('PEOPLE · ')
  server.answers.departments = []
  await part.press('TRY AGAIN')
  expect(names()).toEqual(['Adam', 'Zoe'])
})

it('adds and renames a function', async () => {
  await people()
  expect(part.text()).toContain('1 PERSON')
  await part.press('+ NEW FUNCTION')
  expect(part.button('SAVE')?.disabled).toBe(true)
  await part.type(' Outbound ', 'input[placeholder="e.g. Foreign Inbound"]')
  await part.press('SAVE')
  expect(server.last('rpc.fn_function_save', 'call')).toEqual({ p_company: 'nile', p_name: 'Outbound', p_id: null })
  await part.press('RENAME')
  await part.type('Arrivals', 'input[placeholder="e.g. Foreign Inbound"]')
  await part.press('SAVE')
  expect(server.last('rpc.fn_function_save', 'call')).toEqual({ p_company: 'nile', p_name: 'Arrivals', p_id: 'f1' })
  expect(part.text()).toContain('Function renamed')
})

it('deleting a function says whom it is taken from, and stays open when it is refused', async () => {
  await people({ 'rpc.fn_function_delete': NO })
  await part.press('DELETE')
  expect(part.text()).toContain('1 person holds this function.')
  const sure = () => [...part.at.querySelectorAll('button')].filter(b => b.textContent === 'DELETE').at(-1)
  await part.press('CANCEL')
  expect(part.text()).not.toContain('1 person holds this function.')
  await part.press('DELETE')
  await act(async () => sure()?.click())
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).toContain('1 person holds this function.')
  server.answers['rpc.fn_function_delete'] = true
  await act(async () => sure()?.click())
  expect(part.text()).toContain('Function deleted')
})

const contact = (id: string, more = {}) => ({
  ...{ id, full_name: id, department: 'Sales', job_title: 'Head', is_main: false, site_id: null },
  ...{ phones: [], emails: [], ...more },
})
function Contacts(props: PartnerProps) {
  const m = usePartner(props)
  return m && createElement('div', null, createElement(PartnerContacts, { m }), m.confirm?.msg)
}
const flash = vi.fn()
async function contacts(can_edit = true) {
  server = fakeDb({
    'rpc.fn_pv2_detail': {
      relationship: { id: 'r1', tenant_id: 'nile', partner_code: 'P1', custom_fields: { departments: ['Sales', ''] } },
      org: { id: 'o1', name: 'Delta' },
      sites: [{ id: 's1', name: 'Port office' }],
      contacts: [contact('Mona', { is_main: true, phones: ['+20 1'], emails: ['m@example.com'] })],
      can_edit,
    },
    'partner_contacts.update': [{ id: 'Mona' }],
    'partner_contacts.insert': [{ id: 'new' }],
  })
  client.db = server.db
  flash.mockClear()
  part = await partOf(Contacts, {
    ...{ id: 'r1', onClose: vi.fn(), onChanged: vi.fn(), roleTypes: [], flash },
    ...{ byHand: true, cname: String, roleLabel: String },
  })
}

it('shows the contacts, and only a person with the right changes them', async () => {
  await contacts(false)
  expect(part.text()).toContain('Contacts · 1')
  expect(part.text()).toContain('+20 1 · m@example.com')
  expect(part.text()).toContain('Departments known: Sales')
  expect(part.button('Edit')).toBeUndefined()
  expect(part.button('+ Add contact')).toBeUndefined()
})

it('adds a contact with phone and e-mail, and changes one without them', async () => {
  await contacts()
  await part.press('+ Add contact')
  expect(part.button('Save')?.disabled).toBe(true)
  await part.type(' Omar ')
  await part.type('s1', 'select')
  await part.press('Main contact')
  await part.press('Save')
  const place = server.calls.find(c => c.verb === 'insert')
  expect(place?.value).toMatchObject({ full_name: 'Omar', site_id: 's1', is_main: true, phone: null, email: null })
  expect(part.button('Save')).toBeUndefined()
  await part.press('Edit')
  await part.type('Mona A.')
  await part.press('Save')
  const change = server.calls.find(c => c.verb === 'update')
  expect(change?.value).toMatchObject({ full_name: 'Mona A.', department: 'Sales' })
  expect(change?.value).not.toHaveProperty('phone')
})

it('a refused contact stays open with what was typed', async () => {
  await contacts()
  server.answers['partner_contacts.insert'] = NO
  await part.press('+ Add contact')
  await part.type('Omar')
  await part.press('Save')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(part.at.querySelector('input')?.value).toBe('Omar')
  await part.press('Cancel')
  await part.press('Delete')
  expect(part.text()).toContain('Delete this contact?')
})

it('an external organization that is not there closes with a word instead of loading for ever', async () => {
  await contacts()
  await part.leave()
  server.answers['rpc.fn_pv2_detail'] = null
  const onClose = vi.fn()
  part = await partOf(Contacts, {
    ...{ id: 'gone', onClose, onChanged: vi.fn(), roleTypes: [], flash },
    ...{ byHand: true, cname: String, roleLabel: String },
  })
  expect(flash).toHaveBeenLastCalledWith('Something went wrong. Please try again.', false)
  expect(onClose).toHaveBeenCalled()
})
