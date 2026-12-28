// The sign-in page: which organization page is opened, what a failure says, and the message that another page leaves.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loginToEmail, usernameToEmail } from '@/infra/session/login'
import { shownLogin, socialProblem, ssoDomain, ssoProblem } from '@/components/login/loginRules'
import { leaveLoginNote, loginNoteCookie, readLoginNote, takeLoginNote } from '@/infra/session/loginNote'

describe('sign-in with the organization', () => {
  it.each([
    ['You@Company.com ', 'company.com'],
    ['you@mail.company.com', 'mail.company.com'],
    ['you', ''],
    ['you@company', ''],
    ['', ''],
  ])('"%s" belongs to "%s"', (email, domain) => expect(ssoDomain(email)).toBe(domain))
  it('says why it did not open', () => {
    const none = /^Organization sign-in is not set up for a\.com\. Use your username and password/
    expect(ssoProblem('a.com')).toMatch(none)
    expect(ssoProblem('a.com', 'No SSO provider assigned for this domain')).toMatch(none)
    expect(ssoProblem('a.com', 'SAML 2.0 is disabled')).toBe('Organization sign-in is not switched on yet.')
    expect(ssoProblem('a.com', 'Too many requests')).toBe('Too many requests')
  })
})

it('Google and LinkedIn', () => {
  expect(socialProblem('Google', 'Unsupported provider: provider is not enabled')).toBe(
    'Google sign-in is not switched on yet.',
  )
  expect(socialProblem('Google', 'Too many requests')).toBe('Too many requests')
})

it('a username is shown without the address of the portal', () => {
  expect(shownLogin('karim@portal.bykonsol.com')).toBe('karim')
  expect(shownLogin('karim@nile.example')).toBe('karim@nile.example')
})

describe('the message for the sign-in page', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('is found between other cookies', () => {
    expect(readLoginNote('a=1; byk_login_note=Session%20ended%3B%20sign%20in; b=2')).toBe('Session ended; sign in')
    expect(readLoginNote('x_byk_login_note=1; a=byk_login_note=2')).toBe('')
    expect(readLoginNote('byk_login_note=%')).toBe('')
    expect(readLoginNote('')).toBe('')
  })
  it('is left in the browser and taken once', () => {
    const page = { cookie: '' }
    vi.stubGlobal('document', page)
    expect(takeLoginNote()).toBe('')
    expect(page.cookie).toBe('')
    leaveLoginNote('Ended; again')
    expect(page.cookie).toBe('byk_login_note=Ended%3B%20again; path=/login; max-age=120; samesite=lax')
    expect(takeLoginNote()).toBe('Ended; again')
    expect(page.cookie).toBe('byk_login_note=; path=/login; max-age=0; samesite=lax')
  })
  it('goes only to the sign-in page, and only encrypted when the site is', () => {
    const cookie = { name: 'byk_login_note', value: 'x', path: '/login', maxAge: 120, sameSite: 'lax' }
    expect(loginNoteCookie('x', true)).toEqual({ ...cookie, secure: true })
    expect(loginNoteCookie('x', false)).toEqual({ ...cookie, secure: false })
  })
})

it('the account that is made is the one the sign-in page looks for', () => {
  expect(usernameToEmail(' Karim.Ahmed ')).toBe('karim.ahmed@portal.bykonsol.com')
  expect(usernameToEmail('Karim@Nile.example')).toBe('karim@nile.example')
  for (const name of ['karim.ahmed', 'karim@nile.example']) expect(loginToEmail(name)).toBe(usernameToEmail(name))
})
