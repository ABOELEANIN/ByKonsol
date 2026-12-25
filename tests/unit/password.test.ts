// ASC-05 (security framework): rules for temporary passwords set by an admin.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { leakedPassword, passwordRefusal, TEMP_PASSWORD_RULE, tempPasswordProblem } from '@/shared/lib/password'

describe('tempPasswordProblem', () => {
  it.each([
    '',
    'short1',
    'abcdefghijk',
    '12345678901',
    '123456@abcd',
    'Password123',
    'ByKonsol2026x',
    'MyLogistics26x',
    'admin12345xy',
  ])('refuses %j', p => expect(tempPasswordProblem(p)).toBe(TEMP_PASSWORD_RULE))
  it.each(['Tq7vLm2pXz', 'river42-Lantern', 'k9Gh3Jw0Pq1s'])('accepts %j', p =>
    expect(tempPasswordProblem(p)).toBeNull(),
  )
})

it.each([
  ['New password should be different from the old password.', 'Choose a password you have not used before'],
  ['Password should be at least 8 characters.', 'Use at least 8 characters, with letters and numbers'],
  ['Password is known to be weak and easy to guess', 'Use at least 8 characters, with letters and numbers'],
  ['Auth session missing!', 'Something went wrong. Please try again'],
])('a refusal of the sign-in service is told in our own words: %s', (said, shown) =>
  expect(passwordRefusal(said)).toBe(shown),
)

describe('leakedPassword', () => {
  afterEach(() => vi.unstubAllGlobals())
  // SHA-1 of "password" is 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8
  const answer = (text: string, status = 200) => {
    const call = vi.fn(async (_url: string) => new Response(text, { status }))
    vi.stubGlobal('fetch', call)
    return call
  }
  it('finds a leaked password and sends only 5 characters of its fingerprint', async () => {
    const call = answer('003CD215739D7C1B2218670D26F81408237:2\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:9659365')
    expect(await leakedPassword('password')).toBe(true)
    expect(call.mock.calls[0][0]).toBe('https://api.pwnedpasswords.com/range/5BAA6')
  })
  it('accepts one that is not in the list, or only as padding', async () => {
    answer('003CD215739D7C1B2218670D26F81408237:2\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:0')
    expect(await leakedPassword('password')).toBe(false)
  })
  it('locks nobody out when the list cannot be reached', async () => {
    answer('', 503)
    expect(await leakedPassword('password')).toBe(false)
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
    expect(await leakedPassword('password')).toBe(false)
  })
})
