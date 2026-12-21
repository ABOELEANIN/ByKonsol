// ASC-05 (docs/security/framework.md): rules for temporary passwords set by an admin.
import { describe, expect, it } from 'vitest'
import { TEMP_PASSWORD_RULE, tempPasswordProblem } from '@/shared/lib/password'

describe('tempPasswordProblem', () => {
  it.each(['', 'short1', 'abcdefghijk', '12345678901', '123456@abcd', 'Password123', 'ByKonsol2026x', 'admin12345xy'])(
    'refuses %j',
    p => expect(tempPasswordProblem(p)).toBe(TEMP_PASSWORD_RULE),
  )
  it.each(['Tq7vLm2pXz', 'river42-Lantern', 'k9Gh3Jw0Pq1s'])('accepts %j', p =>
    expect(tempPasswordProblem(p)).toBeNull(),
  )
})
