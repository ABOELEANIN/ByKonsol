// ASC-06, ASC-22, ASC-23 (docs/security/framework.md): registration and forgotten passwords.
import { describe, expect, it } from 'vitest'
import { isEmail, isPortalAddress, newPasswordProblem, stepProblem } from '@/features/signup/lib/rules'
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
  it('stops an onboarding step until it is filled in', () => {
    const f = { full_name: 'Test Person', company_name: 'Test Co', country_code: 'EG', tax_id: '123-456-789' }
    expect(stepProblem(1, f)).toBeNull()
    expect(stepProblem(0, { ...f, full_name: '' })).toBeTruthy()
    expect(stepProblem(0, { ...f, tax_id: '' })).toBeNull()
    expect(stepProblem(1, { ...f, tax_id: '--1--' })).toBeTruthy()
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
