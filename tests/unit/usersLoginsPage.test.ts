// @vitest-environment jsdom
// USERS & LOGINS: the people of every organization, their login, and what may be done with it.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import UsersLoginsClient from '@/features/company/components/UsersLoginsClient'
import type { ULUser } from '@/features/company/lib/logins'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown, refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: backend.refresh }) }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const org = (id: string, name: string, more = {}) => ({
  ...{ id, name, company_type: 'customer', is_platform: false, is_active: true, tax_id: null, ...more },
})
const user = (id: string, full_name: string, portal_role: string | null, tenant_id: string, more = {}) =>
  ({
    ...{ id, full_name, portal_role, tenant_id, username: id, email: null, is_active: true, is_protected: false },
    ...{ must_change_password: false, removed_at: null, department_id: null, ...more },
  }) as ULUser
const open = async () => {
  server = fakeDb({})
  backend.is = server.db
  page = await partOf(UsersLoginsClient, {
    companies: [
      org('c0', 'ByKONSOL', { is_platform: true }),
      org('c1', 'Nile', { is_active: false }),
      org('c2', 'Empty'),
    ],
    users: [
      user('u0', 'Owner', 'super_admin', 'c0', { is_protected: true }),
      user('u1', 'Mona', null, 'c1', { department_id: 'd1' }),
      user('u2', 'Ali', 'logistics_manager', 'c1', { must_change_password: true }),
    ],
    invites: [
      {
        id: 'i1',
        full_name: 'Sara',
        organization_id: 'c1',
        portal_role: null,
        email: 's@x.com',
        username: null,
      },
    ],
    departments: [{ id: 'd1', name: 'Customs' }],
    viewerId: 'u0',
  })
}
const toggle = (name: string) =>
  act(async () =>
    [...page.at.querySelectorAll<HTMLElement>('button[aria-expanded]')]
      .find(b => b.textContent?.includes(name))
      ?.click(),
  )
beforeEach(() => {
  window.history.replaceState(null, '', '/platform/users')
  backend.refresh.mockClear()
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => page.leave())

it('an organization shows its people, who waits for a login, and who has none', async () => {
  await open()
  expect(page.text()).toContain('1 AWAITING LOGIN')
  await toggle('Nile')
  for (const text of ['Mona', 'Customs', 'TEMPORARY PASSWORD', 'Sara', 'CREATE LOGIN', 'INACTIVE'])
    expect(page.text()).toContain(text)
  await toggle('Nile')
  expect(page.text()).not.toContain('Mona')
  await toggle('Empty')
  expect(page.text()).toContain('NO PEOPLE IN THIS ORGANIZATION YET')
  await toggle('ByKONSOL')
  expect(page.text()).toContain('YOU')
})

it('a link to a person opens the organization and marks the person', async () => {
  window.history.replaceState(null, '', '/platform/users?company=c1&user=u1')
  await open()
  expect(document.getElementById('ul-u1')?.style.outline).toContain('1px solid')
})

it('a seat is given after a second question, and the page reads the new roles', async () => {
  await open()
  await toggle('Nile')
  await page.press('MAKE LM')
  expect(page.text()).toContain('The current one becomes an internal user.')
  await page.press('CANCEL')
  expect(server.calls).toHaveLength(0)
  await page.press('MAKE LM')
  const before = server.calls.length
  await page.press('CONFIRM')
  expect(server.calls.length).toBe(before + 1)
  expect(server.calls.at(-1)).toMatchObject({ value: { p_company: 'c1', p_user: 'u1' } })
  expect(page.text()).toContain('Logistics Manager set')
  expect(backend.refresh).toHaveBeenCalledTimes(1)
  await page.press('MAKE LD')
  const name = server.calls.at(-1)?.on ?? ''
  await page.press('CONFIRM')
  expect(server.calls.at(-1)?.on).not.toBe(name)
  expect(page.text()).toContain('Logistics Director set')
})
