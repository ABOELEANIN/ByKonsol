import { beforeEach, describe, expect, it, vi } from 'vitest'
import { answer, fakeDb, sent } from './support/fakeDb'

// Who may make, change and reset a login (src/app/api/admin/logins).
const now = vi.hoisted(() => ({ me: null as object | null, admin: {}, own: {} }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.own }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
vi.mock('@/infra/session/me', () => ({
  getMe: async () => now.me,
  usernameToEmail: (name: string) => (name.includes('@') ? name : `${name}@login.example`).toLowerCase(),
}))
const { POST, PATCH } = await import('@/app/api/admin/logins/route')
const { POST: RESET } = await import('@/app/api/admin/logins/reset/route')

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const NILE = uuid(1)
const DELTA = uuid(2)
const PERSON = uuid(7)
const GOOD = 'Harbour77Crane'
const person = (portal_role: string, more: object = {}) => ({
  id: uuid(9),
  tenant_id: NILE,
  portal_role,
  isSuperAdmin: portal_role === 'super_admin',
  isPlatformAdmin: ['super_admin', 'portal_admin'].includes(portal_role),
  ...more,
})
const login = (more: object = {}) => ({
  ...{
    username: 'mona@nile.example',
    password: GOOD,
    organization_id: NILE,
    full_name: 'Mona Adel',
    portal_role: 'stakeholder_user',
  },
  ...more,
})

/** The database of one test: an organization of this kind, and what else the test says. */
function world(who: object | null, kind = 'customer', admin: object = {}, own: object = {}) {
  now.me = who
  const a = fakeDb({
    'rpc.fn_companies': [{ id: NILE, company_type: kind }],
    'portal_invites.insert': (c: { value: unknown }) => ({ id: uuid(5), ...(c.value as object) }),
    'auth.createUser': { user: { id: PERSON } },
    ...admin,
  })
  const o = fakeDb({ ...own })
  now.admin = a.db
  now.own = o.db
  return a
}
beforeEach(() => vi.stubGlobal('fetch', async () => new Response('')))

describe('making a login', () => {
  it('makes the invitation and the login of an internal user', async () => {
    const db = world(person('logistics_manager'))
    expect(await answer(await POST(sent(login({ id_number: 'A1', id_type: 'PASSPORT', id_country: 'eg' }))))).toEqual({
      ...{ status: 200, ok: true, user_id: PERSON, username: 'mona@nile.example' },
    })
    expect(db.writes()).toEqual(['portal_invites.insert', 'auth.createUser'])
    expect(db.last('portal_invites', 'insert')).toMatchObject({
      ...{
        organization_id: NILE,
        email: 'mona@nile.example',
        passport_number: 'A1',
        national_id: null,
        nationality: 'EG',
      },
    })
  })

  it.each(['super_admin', 'portal_admin', 'logistics_manager'])(
    'the username that %s gives is an e-mail address',
    async who => {
      const db = world(person(who))
      expect((await POST(sent(login({ username: 'Mona@Nile.example' })))).status).toBe(200)
      expect(db.last('portal_invites', 'insert')).toMatchObject({
        username: 'Mona@Nile.example',
        email: 'mona@nile.example',
      })
      // a plain name, half an address, and an address of the portal itself, behind which there is no mailbox
      for (const username of ['mona', 'mona@nile', 'mona@portal.bykonsol.com']) {
        const no = world(person(who))
        expect(await answer(await POST(sent(login({ username }))))).toMatchObject({
          status: 400,
          error: expect.stringMatching(/must be the e-mail address/),
        })
        expect(no.writes()).toEqual([])
      }
    },
  )
  it('an address that has an account already is called taken', async () => {
    const error = { code: 'email_exists', message: 'registered' }
    const db = world(person('portal_admin'), 'customer', { 'auth.createUser': { error } })
    expect(await answer(await POST(sent(login())))).toMatchObject({
      status: 409,
      error: expect.stringMatching(/already in use/),
    })
    expect(db.writes().at(-1)).toBe('portal_invites.delete')
  })

  // who, the role asked for, the kind of organization, may they
  it.each([
    ['super_admin', 'super_admin', 'customer', false],
    ['super_admin', 'portal_admin', 'customer', true],
    ['portal_admin', 'portal_admin', 'customer', false],
    ['super_admin', 'logistics_director', 'customer', true],
    ['super_admin', 'logistics_director', 'stakeholder', false],
    ['portal_admin', 'logistics_director', 'customer', false],
    ['portal_admin', 'logistics_manager', 'customer', true],
    ['portal_admin', 'logistics_manager', 'stakeholder', false],
    ['portal_admin', 'stakeholder_user', 'customer', true],
    ['logistics_manager', 'logistics_manager', 'customer', false],
    ['logistics_manager', 'stakeholder_admin', 'customer', false],
    ['stakeholder_admin', 'stakeholder_user', 'stakeholder', true],
    ['stakeholder_admin', 'stakeholder_admin', 'stakeholder', false],
    ['stakeholder_user', 'stakeholder_user', 'customer', false],
  ])('%s makes a %s in a %s: %s', async (who, portal_role, kind, may) => {
    const db = world(person(who), kind)
    const res = await POST(sent(login({ portal_role })))
    expect(res.status).toBe(may ? 200 : 403)
    if (!may) expect(db.writes()).toEqual([])
  })

  it.each([
    [true, 200],
    [false, 403],
  ])('a manager helps an external organization only when the database allows it: %s', async (allowed, status) => {
    const db = world(
      person('logistics_manager', { tenant_id: DELTA }),
      'stakeholder',
      {},
      { 'rpc.fn_can_manage_partner_company': allowed },
    )
    expect((await POST(sent(login({ portal_role: 'stakeholder_admin' })))).status).toBe(status)
    expect(db.writes().length > 0).toBe(allowed)
  })

  it.each([
    ['no e-mail address', login({ username: 'ab' }), {}, {}, 400, /must be the e-mail address/],
    ['a weak password', login({ password: 'password1234' }), {}, {}, 400, /at least 10/],
    ['no full name', login({ full_name: '' }), {}, {}, 400, /required/],
    ['an unknown invitation', login({ invite_id: uuid(5) }), {}, {}, 404, /Invite not found/],
    [
      'a used invitation',
      login({ invite_id: uuid(5) }),
      { portal_invites: { accepted_at: 'x' } },
      {},
      409,
      /already has/,
    ],
    ['an unknown organization', login(), { 'rpc.fn_companies': [] }, {}, 404, /Organization not found/],
    ['no country of the ID', login({ id_number: '1', id_country: '9' }), {}, {}, 400, /country that issued/],
    [
      'the ID of somebody else',
      login({ id_number: '1' }),
      {},
      { 'rpc.fn_person_id_owner': 'Omar' },
      409,
      /belongs to Omar/,
    ],
    [
      'an ID that cannot be looked up now',
      login({ id_number: '1' }),
      {},
      { 'rpc.fn_person_id_owner': { error: { message: 'lost' } } },
      400,
      /^lost$/,
    ],
    [
      'a department of others',
      login({ department_ids: [uuid(3)] }),
      { departments: [] },
      {},
      400,
      /department belongs/,
    ],
    ['a function of others', login({ function_ids: [uuid(3)] }), { functions: [] }, {}, 400, /function belongs/],
    ['a manager from elsewhere', login({ manager_id: uuid(3) }), {}, {}, 400, /manager must work/],
    ['a name that is taken', login(), { users: { id: uuid(3) } }, {}, 409, /already in use/],
    ['a refused invitation', login(), { 'portal_invites.insert': { error: { message: 'no' } } }, {}, 400, /^no$/],
  ])('refuses %s, and makes no login', async (_, body, admin, own, status, error) => {
    const db = world(person('portal_admin'), 'customer', admin, own)
    expect(await answer(await POST(sent(body)))).toEqual({ status, ok: false, error: expect.stringMatching(error) })
    expect(db.writes()).not.toContain('auth.createUser')
  })

  it('a leaked password is refused', async () => {
    world(person('portal_admin'))
    const { createHash } = await import('node:crypto')
    const hash = createHash('sha1').update(GOOD).digest('hex').toUpperCase()
    vi.stubGlobal('fetch', async () => new Response(`${hash.slice(5)}:12`))
    expect((await answer(await POST(sent(login())))).error).toMatch(/data leak/)
  })

  it('a login that fails leaves no invitation behind, and an older invitation stays', async () => {
    const failed = { 'auth.createUser': { error: { message: 'mail server' } } }
    const made = world(person('portal_admin'), 'customer', failed)
    expect(await answer(await POST(sent(login())))).toEqual({ status: 400, ok: false, error: 'mail server' })
    expect(made.writes().at(-1)).toBe('portal_invites.delete')

    const invite = { id: uuid(5), organization_id: NILE, full_name: 'Mona', portal_role: 'stakeholder_user' }
    const older = world(person('portal_admin'), 'customer', { ...failed, portal_invites: invite })
    expect((await POST(sent(login({ invite_id: uuid(5) })))).status).toBe(400)
    expect(older.writes()).toEqual(['portal_invites.update', 'auth.createUser', 'portal_invites.update'])
    expect(older.last('portal_invites', 'update')).toEqual({ email: null })
  })
})

describe('changing a login', () => {
  const change = (who: string, user: object, body: object, kind = 'customer', more: object = {}) => {
    const users = {
      id: PERSON,
      tenant_id: NILE,
      username: 'mona',
      portal_role: 'stakeholder_user',
      is_protected: false,
      ...user,
    }
    // the second question for a person asks who else has the name
    const db = world(person(who), kind, {
      users: (c: { filters: unknown[][] }) => (c.filters.some(f => f[0] === 'ilike') ? null : users),
      ...more,
    })
    return { db, res: PATCH(sent({ user_id: PERSON, ...body }, 'PATCH')) }
  }

  it('changes the name in both places', async () => {
    const { db, res } = change('portal_admin', {}, { username: 'Mona@Nile.example' })
    expect((await res).status).toBe(200)
    expect(db.writes()).toEqual(['auth.updateUserById', 'users.update'])
    expect(db.last('users', 'update')).toEqual({ username: 'Mona@Nile.example', email: 'mona@nile.example' })
  })

  it('an address of somebody else is called taken', async () => {
    const error = { code: 'email_exists', message: 'registered' }
    const { db, res } = change('portal_admin', {}, { username: 'omar@nile.example' }, 'customer', {
      'auth.updateUserById': { error },
    })
    expect(await answer(await res)).toMatchObject({ status: 409, error: expect.stringMatching(/already in use/) })
    expect(db.writes()).toEqual(['auth.updateUserById'])
  })

  it('takes the new name back when the second place refuses it', async () => {
    const { db, res } = change('portal_admin', {}, { username: 'nadia@nile.example' }, 'customer', {
      'users.update': { error: { message: 'no' } },
    })
    expect((await res).status).toBe(400)
    expect(db.writes()).toEqual(['auth.updateUserById', 'users.update', 'auth.updateUserById'])
    expect(db.last('auth', 'updateUserById')).toEqual([PERSON, { email: 'mona@login.example', email_confirm: true }])
  })

  it('nothing changed: nothing is written', async () => {
    const { db, res } = change('portal_admin', {}, { username: 'mona', portal_role: 'stakeholder_user' })
    expect((await res).status).toBe(200)
    expect(db.writes()).toEqual([])
  })

  it.each([
    ['an organization manager', 'logistics_manager', {}, { username: 'x.y' }, 'customer', 403, /Only a Portal Admin/],
    [
      'the protected account',
      'portal_admin',
      { is_protected: true },
      { username: 'x.y' },
      'customer',
      403,
      /Super Admin account/,
    ],
    ['a bad name', 'portal_admin', {}, { username: 'mona.a' }, 'customer', 400, /must be the e-mail address/],
    ['making a Super Admin', 'super_admin', {}, { portal_role: 'super_admin' }, 'customer', 403, /cannot be changed/],
    ['making a Logistics Manager', 'super_admin', {}, { portal_role: 'logistics_manager' }, 'customer', 400, /MAKE LM/],
    [
      'a Portal Admin by a Portal Admin',
      'portal_admin',
      {},
      { portal_role: 'portal_admin' },
      'customer',
      403,
      /Only the Super Admin/,
    ],
    [
      'a role that does not fit',
      'super_admin',
      {},
      { portal_role: 'stakeholder_admin' },
      'customer',
      400,
      /does not fit/,
    ],
    [
      'a director outside a customer',
      'super_admin',
      {},
      { portal_role: 'logistics_director' },
      'stakeholder',
      400,
      /does not fit/,
    ],
  ])('refuses %s', async (_, who, user, body, kind, status, error) => {
    const { db, res } = change(who, user, body, kind)
    expect(await answer(await res)).toEqual({ status, ok: false, error: expect.stringMatching(error) })
    expect(db.writes()).toEqual([])
  })

  it('a new role changes the rights that go with it', async () => {
    const { db, res } = change('super_admin', {}, { portal_role: 'portal_admin' })
    expect((await res).status).toBe(200)
    expect(db.last('users', 'update')).toEqual({ portal_role: 'portal_admin', role: 'ADMIN' })
    const back = change('super_admin', { portal_role: 'portal_admin' }, { portal_role: 'stakeholder_user' })
    await back.res
    expect(back.db.last('users', 'update')).toEqual({ portal_role: 'stakeholder_user', role: 'OPERATOR' })
  })

  it('a name of somebody else is refused', async () => {
    const { res } = change('portal_admin', {}, { username: 'omar@nile.example' }, 'customer', {
      users: { id: PERSON, username: 'mona' },
    })
    expect((await answer(await res)).error).toMatch(/already in use/)
  })
})

describe('a new temporary password', () => {
  const reset = (who: object, user: object | null, more: object = {}) => {
    const users = user && {
      id: PERSON,
      tenant_id: NILE,
      username: 'mona',
      full_name: 'Mona',
      portal_role: 'stakeholder_user',
      ...user,
    }
    const db = world(who, 'customer', { users, ...more })
    return { db, res: RESET(sent({ user_id: PERSON, password: GOOD })) }
  }

  it('signs the person out everywhere and asks for a new password', async () => {
    const { db, res } = reset(person('logistics_manager'), {})
    expect(await answer(await res)).toEqual({ status: 200, ok: true, username: 'mona', full_name: 'Mona' })
    expect(db.last('auth', 'updateUserById')).toEqual([PERSON, { password: GOOD }])
    expect(db.last('rpc.fn__session_end_all', 'call')).toEqual({ p_user: PERSON, p_reason: 'password_reset' })
    expect(db.last('users', 'update')).toEqual({ must_change_password: true })
  })

  it.each([
    ['nobody', person('portal_admin'), null, 404, /not found/],
    ['oneself', person('portal_admin', { id: PERSON }), {}, 400, /your own password/],
    ['the Super Admin', person('portal_admin'), { is_protected: true }, 403, /cannot be reset/],
    ['a removed person', person('portal_admin'), { removed_at: 'x' }, 400, /was removed/],
    ['an internal user, by a Portal Admin', person('portal_admin'), {}, 403, /resets their own/],
    [
      'somebody of another organization',
      person('logistics_manager', { tenant_id: DELTA }),
      {},
      403,
      /your own organization/,
    ],
    ['another manager', person('logistics_manager'), { portal_role: 'logistics_manager' }, 403, /internal users/],
    ['a colleague, by an internal user', person('stakeholder_user'), {}, 403, /internal users/],
  ])('refuses %s', async (_, who, user, status, error) => {
    const { db, res } = reset(who, user)
    expect(await answer(await res)).toEqual({ status, ok: false, error: expect.stringMatching(error) })
    expect(db.writes()).toEqual([])
  })

  it.each([
    [{ 'auth.updateUserById': { error: { message: 'down' } } }, 400, /^down$/],
    [{ 'users.update': { error: { message: 'down' } } }, 500, /could not require a new one/],
    [{ 'rpc.fn__session_end_all': { error: { message: 'down' } } }, 500, /sessions were not ended/],
  ])('says which part failed: %o', async (more, status, error) => {
    const { res } = reset(person('portal_admin'), { portal_role: 'logistics_manager' }, more)
    expect(await answer(await res)).toEqual({ status, ok: false, error: expect.stringMatching(error) })
  })
})

describe('answers that do not come', () => {
  const invited = { id: uuid(5), organization_id: NILE, full_name: 'Mona', portal_role: 'stakeholder_user' }
  it('lists that are empty belong to nobody', async () => {
    const lists = { departments: null, functions: null }
    world(person('portal_admin'), 'customer', lists)
    expect((await answer(await POST(sent(login({ department_ids: [uuid(3)] }))))).error).toMatch(/department/)
    expect((await answer(await POST(sent(login({ function_ids: [uuid(3)] }))))).error).toMatch(/function/)
  })
  it('a list that is not read is not called one of another organization', async () => {
    const no = { error: { message: 'no' } }
    world(person('portal_admin'), 'customer', { departments: no, functions: no })
    for (const chosen of [{ department_ids: [uuid(3)] }, { function_ids: [uuid(3)] }])
      expect(await answer(await POST(sent(login(chosen))))).toMatchObject({ error: expect.stringMatching(/try again/) })
  })
  it('an invitation that cannot be changed makes no login', async () => {
    const admin = { portal_invites: invited, 'portal_invites.update': { error: { message: 'no' } } }
    const db = world(person('portal_admin'), 'customer', admin)
    expect(await answer(await POST(sent(login({ invite_id: uuid(5) }))))).toEqual({
      status: 400,
      ok: false,
      error: 'no',
    })
    expect(db.writes()).not.toContain('auth.createUser')
  })
  it('a login that does not come back is told', async () => {
    world(person('portal_admin'), 'customer', { 'auth.createUser': {} })
    expect((await answer(await POST(sent(login())))).error).toBe('Could not create the login')
  })
  it('functions of the organization go with the invitation', async () => {
    const db = world(person('portal_admin'), 'customer', { functions: [{ id: uuid(3) }] })
    expect((await POST(sent(login({ function_ids: [uuid(3), uuid(3)] })))).status).toBe(200)
    expect(db.last('portal_invites', 'insert')).toMatchObject({ function_ids: [uuid(3)] })
  })
  it('a change that is refused anywhere changes nothing', async () => {
    const user = { id: PERSON, tenant_id: NILE, username: null, portal_role: 'stakeholder_user', is_protected: false }
    const users = (c: { filters: unknown[][] }) => (c.filters.some(f => f[0] === 'ilike') ? null : user)
    const change = async (body: object, more: object) => {
      const db = world(person('portal_admin'), 'customer', { users, ...more })
      return [await answer(await PATCH(sent({ user_id: PERSON, ...body }, 'PATCH'))), db.writes()] as const
    }
    const lost = { error: { message: 'lost' } }
    expect((await change({ username: 'mona@nile.example' }, { users: null }))[0].status).toBe(404)
    expect((await change({ portal_role: 'stakeholder_admin' }, { 'rpc.fn_companies': lost }))[0].error).toBe('lost')
    const [refused, writes] = await change({ username: 'mona@nile.example' }, { 'auth.updateUserById': lost })
    expect([refused.error, writes]).toEqual(['lost', ['auth.updateUserById']])
    // there was no name before, so there is none to put back
    expect((await change({ username: 'mona@nile.example' }, { 'users.update': lost }))[1]).toEqual([
      ...['auth.updateUserById', 'users.update'],
    ])
  })
})
