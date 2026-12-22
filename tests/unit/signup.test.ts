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
import { phoneFull, phoneLocal, taxProblem, type FormCountry } from '@/features/signup/lib/phone'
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
    phone_pattern: null,
    tax_format: null,
    tax_pattern: null,
    no_tax: false,
    flag: null,
    ...rest,
  })
  const EG = country('EG', '+20', { phone_pattern: '^(1[0-25][0-9]{8}|2[0-9]{8})$', tax_pattern: '^[0-9]{9}$' })
  const AG = country('AG', '+1 268', { phone_pattern: '^268[0-9]{7}$', no_tax: true })
  const all = [EG, AG]
  const you: PersonForm = {
    full_name: 'Test Person',
    phone: '0100 123 4567',
    phone_country: 'EG',
    requested_role: 'LM',
  }
  const org = { ...EMPTY_ORG, company_name: 'Test Co', country_code: 'EG', tax_id: '123-456-789' }

  it.each(['0100 123 4567', '100-123-4567', '+20 100 123 4567', '0020 1001234567', '٠١٠٠١٢٣٤٥٦٧'])(
    'reads the phone number %j',
    v => expect(phoneFull(EG, v)).toBe('+201001234567'),
  )
  it('reads a number with or without the area code of the dial prefix', () => {
    expect(phoneFull(AG, '464 1234')).toBe('+12684641234')
    expect(phoneFull(AG, '1 268 464 1234')).toBe('+12684641234')
    expect(phoneLocal(AG, '+12684641234')).toBe('2684641234')
  })
  it.each(['', '0100 123 456', '+44 7781 123456', 'call me'])('refuses the phone number %j', v =>
    expect(phoneFull(EG, v)).toBeNull(),
  )
  it('is not blocked by a pattern typed wrongly in Master Data', () =>
    expect(phoneFull({ ...EG, phone_pattern: '^(1' }, '12345')).toBe('+2012345'))
  it('warns about an odd tax ID and only needs one where the country issues them', () => {
    expect(taxProblem(EG, '123-456-789')).toBeNull()
    expect(taxProblem(EG, '1234567')).toBe('FORMAT')
    expect(taxProblem(EG, '--1--')).toBe('MISSING')
    expect(taxProblem(EG, 'TMP-123456')).toBe('MISSING')
    expect(taxProblem(AG, '')).toBeNull()
  })
  it('stops the first step until name, phone and function are filled in', () => {
    expect(stepProblem(0, you, [EMPTY_ORG], all)).toBeNull()
    for (const gap of [
      { full_name: '' },
      { phone: '' },
      { phone_country: '' },
      { phone: '12' },
      { requested_role: '' as const },
    ])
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
    expect(linkOrigin('https://evil.example', false)).toBe('https://bykonsol.vercel.app')
    expect(linkOrigin('http://localhost:3000', false)).toBe('https://bykonsol.vercel.app')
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
