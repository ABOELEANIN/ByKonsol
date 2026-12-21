// ASVS V1 (CSS injection) and CWE-918 (server-side request forgery) helpers.
import { describe, expect, it } from 'vitest'
import { cssColor, cssNum } from '@/shared/lib/cssSafe'
import { publicHttpsUrl } from '@/infra/http/fetchPublic'

describe('cssColor', () => {
  it.each(['#0B1220', '#abc', 'rgb(1, 2, 3)', 'hsla(200, 50%, 40%, .5)', 'teal'])('keeps %j', v =>
    expect(cssColor(v, '#000')).toBe(v),
  )
  it.each(['red}</style><script>alert(1)</script>', 'url(javascript:x)', 'red;background:url(x)', ''])('drops %j', v =>
    expect(cssColor(v, '#000')).toBe('#000'),
  )
})

describe('cssNum', () => {
  it('keeps numbers and drops text', () => {
    expect(cssNum('120', 0)).toBe(120)
    expect(cssNum('1px;}body{', 0)).toBe(0)
  })
})

describe('publicHttpsUrl', () => {
  it('allows a public https host', () => expect(publicHttpsUrl('https://example.com/a.pdf')).not.toBeNull())
  it.each([
    'http://example.com/a.pdf',
    'https://localhost/a.pdf',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.1/a.pdf',
    'https://[::1]/a.pdf',
    'https://user:pw@example.com/a.pdf',
    'https://example.com:8443/a.pdf',
    'file:///etc/passwd',
  ])('refuses %j', u => expect(publicHttpsUrl(u)).toBeNull())
})
