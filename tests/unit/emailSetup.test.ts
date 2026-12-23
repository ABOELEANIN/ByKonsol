import { describe, expect, it } from 'vitest'
import {
  byDepartment,
  canSave,
  canTest,
  connectionOf,
  firstWay,
  formOf,
  presetAfterEmail,
  presetFor,
  providerLabel,
  serversOf,
  type Dept,
  type Func,
  type Mailbox,
} from '@/features/messaging/lib/emailSetup'

const empty = formOf()
const filled = { ...empty, imap_host: 'mail.a.com', smtp_host: 'mail.a.com' }

describe('the provider', () => {
  it('follows from the address', () => {
    expect(['a@gmail.com', 'a@MSN.com', 'a@outlook.fr', 'a@notgmail.com.eg', ''].map(presetFor)).toEqual([
      ...['gmail', 'outlook', 'outlook', 'custom', 'custom'],
    ])
  })
  it('is signed in to when that is set up, else its servers are used', () => {
    const both = { google: true, microsoft: true }
    expect(firstWay(null, 'a@gmail.com', both)).toBe('gmail-oauth')
    expect(firstWay(null, 'a@live.com', both)).toBe('outlook-oauth')
    expect(firstWay(null, 'a@gmail.com', { google: false, microsoft: true })).toBe('imap')
    expect(firstWay({ provider: 'imap' }, 'a@gmail.com', both)).toBe('imap')
  })
  it('has a name on the line of the mailbox', () => {
    const label = (provider: string, imap_host: string | null) => providerLabel({ provider, imap_host })
    expect(label('gmail', null)).toBe('GMAIL · GOOGLE SIGN-IN')
    expect(label('outlook', null)).toBe('OUTLOOK · MICROSOFT SIGN-IN')
    expect(
      ['imap.gmail.com', 'outlook.office365.com', 'imap.zoho.com', 'mail.a.com', null].map(h => label('imap', h)),
    ).toEqual([...['GMAIL', 'OUTLOOK', 'ZOHO', 'IMAP', 'IMAP']])
  })
})

describe('the servers', () => {
  it('are those of the provider, or mail.<domain>', () => {
    expect(serversOf('outlook', 'a@b.com', empty)).toMatchObject({ smtp_host: 'smtp.office365.com', smtp_port: '587' })
    expect(serversOf('custom', 'a@b.com', empty)).toMatchObject({ imap_host: 'mail.b.com', smtp_host: 'mail.b.com' })
    expect(serversOf('custom', 'a', filled)).toMatchObject({ imap_host: 'mail.a.com', imap_port: '993' })
  })
  it('stay as chosen or typed when the address is corrected later', () => {
    expect(presetAfterEmail('a@gmail.com', null, filled)).toBe('gmail')
    expect(presetAfterEmail('a@b.com', 'zoho', filled)).toBeNull()
    expect(presetAfterEmail('a@b.com', 'custom', empty)).toBe('custom')
  })
})

describe('testing and saving', () => {
  const typed = { ...filled, password: 'x' }
  it('the address is the user name when none is typed', () => {
    expect(connectionOf(' a@b.com ', typed)).toMatchObject({ email: 'a@b.com', username: 'a@b.com', imap_port: 993 })
    expect(connectionOf('a@b.com', { ...typed, username: ' u ' }).username).toBe('u')
  })
  it('a test needs a password; a save needs a passed test, or a saved password', () => {
    expect([canTest('a@b.com', typed), canTest('a@b.com', filled), canTest('a', typed)]).toEqual([true, false, false])
    expect(canSave('a@b.com', typed, false, true)).toBe(false)
    expect(canSave('a@b.com', typed, true, false)).toBe(true)
    expect(canSave('a@b.com', filled, false, true)).toBe(true)
    expect(canSave('a@b.com', filled, false, false)).toBe(false)
    expect(canSave('a@b.com', { ...typed, smtp_host: '' }, true, true)).toBe(false)
  })
  it('a connected mailbox starts with its own servers, without its password', () => {
    const m = { imap_host: 'h', imap_port: 143, imap_use_ssl: false, username: 'u' } as Mailbox
    expect(formOf(m)).toMatchObject({ imap_host: 'h', imap_port: '143', imap_ssl: false, smtp_ssl: true, password: '' })
  })
})

it('functions stand under their department, or under none', () => {
  const dept = (id: string) => ({ id, name: id }) as Dept
  const f = (id: string, department_id: string | null) => ({ id, department_id }) as Func
  const { groups, loose } = byDepartment([dept('A'), dept('B')], [f('1', 'A'), f('2', null), f('3', 'gone')])
  expect(groups.map(g => [g.dept.id, g.functions.map(x => x.id)])).toEqual([['A', ['1']]])
  expect(loose.map(x => x.id)).toEqual(['2', '3'])
})
