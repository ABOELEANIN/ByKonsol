// The questions of registration and forgot password: a list or an account that cannot be read is not an empty one.
import { describe, expect, it } from 'vitest'
import * as signup from '@/features/signup/data/admin.server'
import { fakeDb } from './support/fakeDb'

type Admin = Parameters<typeof signup.hasProfile>[0]
const NO = { error: { message: 'lost' } }
const world = (answers: object = {}) => {
  const server = fakeDb(answers as Record<string, unknown>)
  return { server, admin: server.db as unknown as Admin }
}

describe('registration', () => {
  it('an account that cannot be read stops, it is not a new one', async () => {
    await expect(signup.hasProfile(world({ users: NO }).admin, 'u')).rejects.toThrow('lost')
    expect(await signup.hasProfile(world({ users: { id: 'u' } }).admin, 'u')).toBe(true)
    expect(await signup.hasProfile(world().admin, 'u')).toBe(false)
    await expect(signup.recoveryTarget(world({ 'rpc.fn_recovery_target': NO }).admin, 'x')).rejects.toThrow('lost')
    await expect(signup.formCountries(world({ 'rpc.fn_signup_countries': NO }).admin, 'en')).rejects.toThrow('lost')
  })
  it('countries stand in the order of the language', async () => {
    const { admin } = world({ 'rpc.fn_signup_countries': [{ name: 'Oman' }, { name: 'Égypte' }, { name: 'France' }] })
    expect((await signup.formCountries(admin, 'fr')).map(c => c.name)).toEqual(['Égypte', 'France', 'Oman'])
  })
  it('only an unfinished registration is dropped', async () => {
    const drop = async (answers: object) => {
      const { server, admin } = world(answers)
      return [await signup.dropDraft(admin, 'u'), server.writes()]
    }
    expect(await drop({ organization_signups: { status: 'SENT' } })).toEqual([false, []])
    expect(await drop({})).toEqual([true, []])
    expect(await drop({ organization_signups: { status: 'DRAFT' } })).toEqual([true, ['organization_signups.delete']])
    await expect(drop({ organization_signups: NO })).rejects.toThrow('lost')
    const refused = { organization_signups: { status: 'DRAFT' }, 'organization_signups.delete': NO }
    await expect(drop(refused)).rejects.toThrow('lost')
  })
  it('the note about a new one goes to real mailboxes, in the language of the person', async () => {
    const users = [
      { email: 'a@n.example', language: 'ar' },
      { email: 'b@n.example', language: null },
      { email: null },
      { email: 'x@portal.bykonsol.com' },
    ]
    expect(await signup.superAdminMails(world({ users }).admin)).toEqual([
      { email: 'a@n.example', language: 'ar' },
      { email: 'b@n.example', language: 'en' },
    ])
    expect(await signup.superAdminMails(world({ users: NO }).admin)).toEqual([])
  })
  it('the mailbox of the portal, with its sign-in', async () => {
    expect(await signup.portalMailbox(world().admin)).toBeNull()
    const box = { 'rpc.fn_assistant_alert_mailbox': [{ kind: 'shared', mailbox_id: 'm' }] }
    expect(await signup.portalMailbox(world(box).admin)).toBeNull()
    const both = world({ ...box, 'rpc.fn_email_smtp_creds': { email: 'p@n.example' } })
    expect(await signup.portalMailbox(both.admin)).toEqual({ email: 'p@n.example' })
    expect(both.server.last('rpc.fn_email_smtp_creds', 'call')).toEqual({ p_kind: 'shared', p_mailbox: 'm' })
  })
})
