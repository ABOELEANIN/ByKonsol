// ASC-06, ASC-22, ASC-23 (security framework): registration and forgotten passwords.
import { describe, expect, it } from 'vitest'
import {
  EMPTY_ORG,
  isEmail,
  isPortalAddress,
  newPasswordProblem,
  stepProblem,
  type PersonForm,
} from '@/features/signup/lib/rules'
import { callingCode, phoneLocal, type FormCountry } from '@/features/signup/lib/phone'
import { codeHash, linkOrigin, rateKey } from '@/features/signup/lib/guard.server'
import { buildMail, MAIL_TEXTS, ownerMail, type MailKind } from '@/features/signup/lib/mailTexts'
import { LOCALES } from '@/infra/i18n/messages'

describe('rules', () => {
  it.each(['a@b.co', 'first.last+x@mail.example.com'])('accepts the address %j', v => expect(isEmail(v)).toBe(true))
  it.each(['', 'a@b', 'a b@c.com', 'a@b.com,c@d.com', '<a@b.com>', `${'a'.repeat(200)}@b.com`])(
    'refuses the address %j',
    v => expect(isEmail(v)).toBe(false),
  )
  it('knows the internal username addresses', () => {
    expect(isPortalAddress('first.last@Portal.ByKonsol.com')).toBe(true)
    expect(isPortalAddress('me@portal.bykonsol.com.example.org')).toBe(false)
  })
  it('checks a chosen password', () => {
    expect(newPasswordProblem('short1', 'short1')).toBeTruthy()
    expect(newPasswordProblem('onlyletters', 'onlyletters')).toBeTruthy()
    expect(newPasswordProblem('river42lantern', 'river42lanterm')).toBeTruthy()
    expect(newPasswordProblem('river42lantern', 'river42lantern')).toBeNull()
  })
})

describe('registration form', () => {
  const country = (code: string, dial: string, rest: Partial<FormCountry> = {}): FormCountry => ({
    code,
    name: code,
    dial,
    phone_format: null,
    tax_format: null,
    no_tax: false,
    flag: null,
    ...rest,
  })
  const EG = country('EG', '+20')
  const AG = country('AG', '+1 268', { no_tax: true })
  const all = [EG, AG]
  const you: PersonForm = {
    full_name: 'Test Person',
    phone: '0100 123 4567',
    phone_country: 'EG',
    requested_role: 'LM',
  }
  const org = {
    ...EMPTY_ORG,
    organization_name: 'Test Co',
    country_code: 'EG',
    tax_id: '123-456-789',
    ...{ operating_regime: 'MNLD', org_type: 'MFG', legal_structure: 'SAE' },
  }

  it('splits a stored number into dial prefix and number', () => {
    expect(callingCode(AG)).toBe('+1')
    expect(phoneLocal(AG, '+12684641234')).toBe('2684641234')
    expect(phoneLocal(EG, '+201001234567')).toBe('1001234567')
  })
  it('stops the first step until name, phone and function are filled in', () => {
    expect(stepProblem(0, you, [EMPTY_ORG], all)).toBeNull()
    for (const gap of [{ full_name: '' }, { phone: '' }, { phone_country: '' }, { requested_role: '' as const }])
      expect(stepProblem(0, { ...you, ...gap }, [EMPTY_ORG], all)).toBeTruthy()
  })
  it('checks every organization of a Logistics Director', () => {
    expect(stepProblem(1, you, [org], all)).toBeNull()
    expect(stepProblem(1, you, [org, { ...org, tax_id: '' }], all)?.org).toBe(1)
    expect(stepProblem(1, you, [org, { ...org, tax_id: '123456789' }], all)?.text).toMatch(/twice/)
    expect(stepProblem(1, you, [org, { ...org, country_code: 'AG', tax_id: '' }], all)).toBeNull()
  })
})

describe('links and codes', () => {
  it('only links to our own addresses', () => {
    expect(linkOrigin('https://bykonsol-test.vercel.app', false)).toBe('https://bykonsol-test.vercel.app')
    expect(linkOrigin('https://evil.example', false)).toBe('https://mylogistics.bykonsol.app')
    expect(linkOrigin('http://localhost:3000', false)).toBe('https://mylogistics.bykonsol.app')
    expect(linkOrigin('http://localhost:3000', true)).toBe('http://localhost:3000')
  })
  it('keeps no address in a rate-limit key', () => {
    expect(rateKey('forgot', ' Me@Example.com ')).toBe(rateKey('forgot', 'me@example.com'))
    expect(rateKey('forgot', 'me@example.com')).not.toContain('example')
  })
  it('ties a code to the person', () => expect(codeHash('u1', '123456')).not.toBe(codeHash('u2', '123456')))
})

describe('account e-mails', () => {
  const kinds: MailKind[] = ['signup', 'reset', 'code', 'lm', 'ld', 'open', 'info', 'rejected']
  it.each(LOCALES.map(l => (typeof l === 'string' ? l : (l as { code: string }).code)))('are complete in %s', l => {
    const t = MAIL_TEXTS[l as keyof typeof MAIL_TEXTS]
    for (const k of kinds) {
      const m = buildMail(k, l, { name: 'N', company: 'ACME', reason: 'WHY', code: '123456', link: 'https://x.test/a' })
      expect(m.subject).toBe(t[k][0])
      expect(m.html + m.text).not.toMatch(/\{(company|reason)\}/)
      expect(t[k][1].includes('{company}')).toBe(['lm', 'ld', 'open', 'info', 'rejected'].includes(k))
      expect(t[k][1].includes('{reason}')).toBe(['info', 'rejected'].includes(k))
    }
  })
  it('escapes what a person typed', () => {
    const bad = '<img src=x onerror=alert(1)>'
    expect(buildMail('rejected', 'en', { name: bad, company: bad, reason: bad }).html).not.toContain('<img')
    const own = ownerMail({ name: bad, email: 'a@b.co', company: bad, held: true, link: 'https://x.test' })
    expect(own.html).not.toContain('<img')
  })
})
