// @vitest-environment jsdom
// MY PROFILE: the own details, the own password, and what an account that acts for another may do.
import { act, createElement } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import ProfileClient from '@/features/account/components/ProfileClient'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown, leaked: false }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('@/features/signup', () => ({
  RecoveryEmailPanel: () => null,
  EmailCodeForm: ({ onDone }: { onDone: () => void }) => createElement('button', { onClick: onDone }, 'NEW ADDRESS IN'),
}))
vi.mock('@/shared/lib/password', async original => ({
  ...(await original<object>()),
  leakedPassword: async () => backend.leaked,
}))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Failed to fetch' } }
const ME = {
  ...{ full_name: 'Mona Ali', phone: '1', username: 'mona', email: 'mona@example.com', company: 'Home' },
  ...{ portal_role: 'logistics_manager', department: null, member_since: '2026-01-01', last_sign_in: null },
  ...{ two_step: true, open_sessions: 2, acting: false, must_change_password: false, password_changed: null },
}
const open = async (profile: unknown = ME, props: { superAdminOf?: string } = {}, answers: object = {}) => {
  backend.leaked = false
  server = fakeDb({ 'rpc.fn_my_profile': profile, ...answers })
  backend.is = server.db
  page = await partOf(ProfileClient, props)
}
const field = (name: string) => {
  const label = [...page.at.querySelectorAll('label')].find(l => l.textContent?.startsWith(name))
  page.at.querySelectorAll('[data-at]').forEach(e => e.removeAttribute('data-at'))
  label?.querySelector('input')?.setAttribute('data-at', '')
  return label?.querySelector('input')
}
const type = async (name: string, text: string) => {
  field(name)
  await page.type(text, '[data-at]')
}
afterEach(() => page.leave())

it('a profile that could not be read is not called missing', async () => {
  await open(NO)
  expect(page.at.querySelector('[role=alert]')).not.toBeNull()
  expect(page.text()).not.toContain('could not be found')
  server.answers['rpc.fn_my_profile'] = ME
  await page.press('TRY AGAIN')
  expect(field('FULL NAME')?.value).toBe('Mona Ali')
  expect(page.text()).toContain('LOGISTICS MANAGER')
})

it('a profile that is not there says who can help', async () => {
  await open(null)
  expect(page.text()).toContain('Your profile could not be found.')
})

it('details are changed, taken back, refused and saved', async () => {
  await open()
  expect(page.button('SAVE DETAILS')?.disabled).toBe(true)
  await type('FULL NAME', 'Mona Hassan')
  await page.press('CANCEL')
  expect(field('FULL NAME')?.value).toBe('Mona Ali')
  await type('PHONE', '22')
  server.answers['rpc.fn_my_profile_save'] = NO
  await page.press('SAVE DETAILS')
  server.answers['rpc.fn_my_profile_save'] = { ok: false, reason: 'The name is too short' }
  await page.press('SAVE DETAILS')
  expect(page.text()).toContain('The name is too short')
  expect(field('PHONE')?.value).toBe('22')
  server.answers['rpc.fn_my_profile_save'] = { ok: true }
  server.answers['rpc.fn_my_profile'] = { ...ME, phone: '22' }
  await page.press('SAVE DETAILS')
  expect(server.last('rpc.fn_my_profile_save', 'call')).toEqual({ p_full_name: 'Mona Ali', p_phone: '22' })
  expect(page.button('SAVE DETAILS')?.disabled).toBe(true)
})

it('a new password: not a leaked one, not one the server refuses; typed details stay', async () => {
  await open()
  const [old, next] = ['blue7river', 'green8mountain']
  await type('FULL NAME', 'Mona Hassan')
  await type('CURRENT PASSWORD', old)
  await type('NEW PASSWORD', next)
  await type('CONFIRM NEW PASSWORD', 'other')
  await page.press('CHANGE PASSWORD')
  expect(server.last('rpc.fn_change_my_password', 'call')).toBeUndefined()
  await type('CONFIRM NEW PASSWORD', next)
  backend.leaked = true
  await page.press('CHANGE PASSWORD')
  expect(page.text()).toContain('found in a data leak')
  backend.leaked = false
  server.answers['rpc.fn_change_my_password'] = { ok: false, reason: 'The current password is wrong' }
  await page.press('CHANGE PASSWORD')
  expect(page.text()).toContain('The current password is wrong')
  server.answers['rpc.fn_change_my_password'] = NO
  await page.press('CHANGE PASSWORD')
  expect(field('NEW PASSWORD')?.value).toBe(next)
  server.answers['rpc.fn_change_my_password'] = { ok: true, ended: 1 }
  await page.press('CHANGE PASSWORD')
  expect(page.text()).toContain('Your other devices were signed out')
  expect(field('NEW PASSWORD')?.value).toBe('')
  expect(field('FULL NAME')?.value).toBe('Mona Hassan')
})

it('who acts for somebody else only looks', async () => {
  await open({ ...ME, acting: true, must_change_password: true })
  expect(page.text()).toContain('You are acting as another user.')
  expect(page.text()).toContain('Your password was set by an admin.')
  expect(field('FULL NAME')?.disabled).toBe(true)
  await act(async () => page.button('CHANGE PASSWORD')?.click())
  expect(server.last('rpc.fn_change_my_password', 'call')).toBeUndefined()
})

const SUPER = { ...ME, id: 'me', portal_role: 'super_admin', username: null, department: 'Portal' }
const PLACES = {
  departments: [
    { id: 'd1', name: 'Portal' },
    { id: 'd2', name: 'Support' },
  ],
  user_departments: [{ department_id: 'd1' }],
}

it('the Super Admin changes the own department and e-mail, and is not sent to an admin', async () => {
  await open(SUPER, { superAdminOf: 'home' }, PLACES)
  expect(page.text()).not.toContain('managed by your admin')
  expect(page.box('DEPARTMENT').value).toBe('d1')
  await page.fill('DEPARTMENT', 'd2')
  await page.press('CANCEL')
  expect(page.box('DEPARTMENT').value).toBe('d1')
  await page.fill('DEPARTMENT', 'd2')
  server.answers['rpc.fn_my_profile_save'] = { ok: true }
  server.answers['rpc.fn_set_user_departments'] = NO
  await page.press('SAVE DETAILS')
  expect(page.button('SAVE DETAILS')?.disabled).toBe(false)
  server.answers['rpc.fn_set_user_departments'] = null
  await page.press('SAVE DETAILS')
  expect(server.last('rpc.fn_set_user_departments', 'call')).toEqual({ p_user: 'me', p_departments: ['d2'] })
  expect(page.button('SAVE DETAILS')?.disabled).toBe(true)
  await page.press('CHANGE E-MAIL')
  server.answers['rpc.fn_my_profile'] = { ...SUPER, email: 'new@example.com' }
  await page.press('NEW ADDRESS IN')
  expect(page.text()).toContain('new@example.com')
})

it('several departments, or a list that cannot be read, are only shown', async () => {
  await open(SUPER, { superAdminOf: 'home' }, { ...PLACES, user_departments: [{ department_id: 'd1' }, {}] })
  expect(page.at.querySelector('select')).toBeNull()
  await page.leave()
  await open(SUPER, { superAdminOf: 'home' }, { ...PLACES, departments: NO })
  expect(page.at.querySelector('select')).toBeNull()
  expect(page.text()).toContain('Portal')
})

it('everybody else is sent to an admin for the e-mail and the department', async () => {
  await open(ME, {}, PLACES)
  expect(page.text()).toContain('managed by your admin')
  expect(page.button('CHANGE E-MAIL')).toBeUndefined()
  expect(page.at.querySelector('select')).toBeNull()
})
