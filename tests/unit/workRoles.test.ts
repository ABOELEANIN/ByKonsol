// @vitest-environment jsdom
// Work roles: who opens which page, the tab WORK ROLES of the approvals, and a guarantee that waits for a second person.
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const given = vi.hoisted(() => ({ db: {}, me: null as object | null }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => given.db }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => given.me }))
vi.mock('next/navigation', async original => ({
  ...(await original<object>()),
  redirect: (to: string) => {
    throw new Error(`to ${to}`)
  },
}))
import { WorkPage } from '@/features/access/workPage'
import { ApprovalsClient } from '@/features/approvals'
import { AREAS, levelsFor, roleName, type WorkRoles } from '@/features/approvals/lib/workRoles'
import { visibleMenu } from '@/features/navigation/lib/visibleMenu'
import { workOpens, type Work } from '@/infra/session/work'

let page: Awaited<ReturnType<typeof partOf>> | undefined
beforeEach(() => void (given.me = null))
afterEach(async () => {
  await page?.leave()
  page = undefined
})

describe('the pages a work role opens', () => {
  const open = async (me: object | null) => {
    given.me = me
    const shown = (await WorkPage({ page: '/customs/landed-cost', children: 'THE PAGE' })) as ReactElement | string
    page = await partOf(() => shown as ReactElement, {})
    return page.text()
  }
  const internal = (work?: Work) => ({ portal_role: 'stakeholder_user', isPlatformAdmin: false, work })

  it('sends a visitor to the sign-in', async () => {
    await expect(open(null)).rejects.toThrow('to /login')
  })
  it('opens for managers and admins without a word', async () => {
    expect(await open({ portal_role: 'logistics_manager' })).toBe('THE PAGE')
  })
  it('stays closed without a role, or with one for something else', async () => {
    expect(await open(internal())).toContain('people whose work role opens it')
    await page?.leave()
    expect(await open(internal({ DUTY: 3 }))).not.toContain('THE PAGE')
  })
  it.each([
    [1, 'Changes are refused'],
    [2, 'You prepare here'],
  ])('says at level %i what the person can do', async (level, words) => {
    const text = await open(internal({ COST: level }))
    expect(text).toContain(words)
    expect(text).toContain('THE PAGE')
  })
  it('says nothing to somebody who may approve', async () => {
    expect(await open(internal({ COST: 3 }))).toBe('THE PAGE')
  })
  it('puts these pages in the menu, and no other', () => {
    const menu = (work?: Work) =>
      visibleMenu({
        ...{ role: 'stakeholder_user', canBuildProcesses: false, modulesKnown: true, allows: () => true, work },
      }).groups.flatMap(g => g.items.map(i => i.href))
    const extra = menu({ COST: 1 }).filter(h => !menu().includes(h))
    expect(extra.sort()).toEqual(['/customs/books', '/customs/cost-adjustments', '/customs/landed-cost'])
    expect([workOpens({ COST: 3 }, '/admin'), workOpens({}, '/customs/trace')]).toEqual([false, false])
  })
})

describe('the tab WORK ROLES', () => {
  const G = { role: 'CUSTOMS_MANAGER', name: 'Sara', first_day: '2026-12-01', last_day: null, note: null, by: 'Ali' }
  const HOME: WorkRoles = {
    roles: [
      {
        ...{ code: 'CUSTOMS_MANAGER', looks_only: false, needs_last_day: false },
        rights: { DUTY: { level: 'APPROVE', standard: 'APPROVE' }, COST: { level: 'NONE', standard: 'SEE' } },
      },
      { code: 'EXTERNAL_REVIEWER', looks_only: true, needs_last_day: true, rights: {} },
    ],
    people: [{ id: 'u2', name: 'Sara' }],
    grants: [
      { ...G, id: 'g1', ended_why: null, state: 'NOW' },
      { ...G, id: 'g2', last_day: '2026-12-05', ended_why: 'Moved to sales', state: 'ENDED' },
    ],
  }
  const APPROVALS = {
    ...{ manager: true, me: 'u1', stands_in: [], setting: { remind: 3, late: 7 } },
    ...{ waiting: [], people: [], handovers: [], decisions: [] },
  }
  let server: ReturnType<typeof fakeDb>
  const open = async (answers: Record<string, unknown> = {}, home: object = APPROVALS) => {
    server = fakeDb({ 'rpc.fn_approvals': home, 'rpc.fn_work_roles': HOME, ...answers })
    given.db = server.db
    page = await partOf(ApprovalsClient as never, {})
    return page
  }
  const sent = (fn: string) => server.last(`rpc.${fn}`, 'call')

  it('is for managers only', async () => {
    const p = await open({}, { ...APPROVALS, manager: false, decides: true })
    expect(p.button('WORK ROLES')).toBeUndefined()
    expect(p.text()).toContain('Nothing waits for an approval.')
  })
  it('shows who has which role, and takes one away with a reason', async () => {
    const p = await open()
    await p.press('WORK ROLES')
    expect(p.text()).toContain('Counts now')
    expect(p.text()).toContain('Moved to sales')
    await p.press('TAKE AWAY')
    await p.type('On leave', '[aria-label="Reason"]')
    await p.press('TAKE AWAY')
    expect(sent('fn_work_role_end')).toEqual({ p_id: 'g1', p_why: 'On leave' })
  })
  it('gives a role to a person', async () => {
    const p = await open()
    await p.press('WORK ROLES')
    await p.press('+ GIVE A ROLE')
    await p.fill('PERSON', 'u2')
    const roleBox = [...p.at.querySelectorAll('select')].at(-1)!
    roleBox.setAttribute('data-now', '')
    await p.type('EXTERNAL_REVIEWER', '[data-now]')
    await p.fill('LAST DAY', '2027-01-31')
    await p.fill('NOTE', 'Yearly review')
    await p.press('SAVE')
    expect(sent('fn_work_role_give')).toMatchObject({
      p: { user_id: 'u2', role: 'EXTERNAL_REVIEWER', last_day: '2027-01-31', note: 'Yearly review' },
    })
  })
  it('changes how far a role goes, and shows what differs from the standard', async () => {
    const p = await open()
    await p.press('WORK ROLES')
    expect(p.text()).toContain('Changed by you')
    await p.type('SEE', `[aria-label="${AREAS.COST}"]`)
    expect(sent('fn_work_right_save')).toEqual({ p_role: 'CUSTOMS_MANAGER', p_area: 'COST', p_level: 'SEE' })
  })
  it('offers a role that only looks nothing more', () => {
    expect(HOME.roles.map(r => levelsFor(r).length)).toEqual([4, 2])
    expect([roleName('INTERNAL_AUDITOR'), roleName('NEW')]).toEqual(['Internal auditor', 'NEW'])
  })
  it('leaves the declarations to the customs team, once there are people for it', async () => {
    const lock = { on: false, since: null, ready: false, module: true }
    const p = await open({ 'rpc.fn_work_roles': { ...HOME, customs_only: lock } })
    await p.press('WORK ROLES')
    expect(p.text()).toContain('First give one person a work role that prepares customs work.')
    expect(p.button('ONLY THE CUSTOMS TEAM')).toHaveProperty('disabled', true)
    await p.leave()
    const q = await open({ 'rpc.fn_work_roles': { ...HOME, customs_only: { ...lock, ready: true } } })
    await q.press('WORK ROLES')
    await q.press('ONLY THE CUSTOMS TEAM')
    expect(sent('fn_customs_only_save')).toEqual({ p_on: true })
    server.answers['rpc.fn_work_roles'] = { ...HOME, customs_only: { ...lock, on: true } }
    await q.press('ONLY THE CUSTOMS TEAM')
    expect(q.button('LET EVERY INTERNAL USER WRITE')).toBeDefined()
  })
  it('says why there is no answer', async () => {
    const p = await open({ 'rpc.fn_work_roles': { error: { message: 'Not allowed' } } })
    await p.press('WORK ROLES')
    expect(p.text()).toContain('Not allowed')
  })
})
