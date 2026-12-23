// MY PROFILE: the role badge, the initials, and the rules for a new password.
import { describe, expect, it } from 'vitest'
import { initialsOf, passwordProblem, roleBadge, strengthOf } from '@/features/account/lib/profile'

describe('the head of the page', () => {
  it('names the role; a role that is not known shows its code', () => {
    expect(roleBadge('logistics_manager')).toEqual(['LOGISTICS MANAGER', '#22C55E'])
    expect(roleBadge('stakeholder_user')?.[0]).toBe('INTERNAL USER')
    expect(roleBadge('new_role')?.[0]).toBe('NEW_ROLE')
    expect(roleBadge(null)).toBeNull()
  })
  it.each([
    ['mona ali hassan', 'MA'],
    ['  Mona ', 'M'],
    [null, '?'],
    ['', '?'],
  ])('initials of %j: %s', (name, letters) => expect(initialsOf(name)).toBe(letters))
})

describe('how strong a password looks', () => {
  it.each([
    ['abc', 'Too weak', 20],
    ['abcdefgh', 'Weak', 40],
    ['abcdefg1', 'Fair', 60],
    ['Abcdefg1', 'Good', 80],
    ['Abcdefg1hijk', 'Strong', 100],
    ['Abcdefg1hijk!', 'Strong', 100],
  ])('%s: %s', (password, word, percent) => expect(strengthOf(password)).toMatchObject({ word, percent }))
})

describe('what is wrong with the three fields', () => {
  const RULE = 'New password needs at least 8 characters, with letters and numbers'
  it.each([
    ['', 'river42lamp', 'river42lamp', 'Enter your current password'],
    ['old', 'river42', 'river42', RULE],
    ['old', 'riverlamp', 'riverlamp', RULE],
    ['old', '123456789', '123456789', RULE],
    ['old', 'river42lamp', 'river42lamb', 'The two new passwords are not the same'],
    ['river42lamp', 'river42lamp', 'river42lamp', 'New password must be different from the current one'],
    ['old', 'river42l', 'river42l', ''],
  ])('%s, %s, %s: %s', (current, next, again, answer) => expect(passwordProblem(current, next, again)).toBe(answer))
})
