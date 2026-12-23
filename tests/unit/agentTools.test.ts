import { describe, expect, it } from 'vitest'
import { asksFirst, recipientPattern, withQuestions } from '@/features/flows/lib/agentTools'

describe('what an AI agent may do on its own', () => {
  it('asks before e-mails and calls to other apps, unless it was switched off', () => {
    for (const type of ['email', 'webhook']) {
      expect(asksFirst({ type })).toBe(true)
      expect(asksFirst({ type, approval: true })).toBe(true)
      expect(asksFirst({ type, approval: false })).toBe(false)
    }
    expect(asksFirst({ type: 'lookup' })).toBe(false)
    expect(asksFirst({ type: 'notify', approval: true })).toBe(true)
  })
  it('leaves boxes without tools as they are', () => {
    expect(withQuestions({ nodes: [{ key: 'a' }, null] })).toEqual({ nodes: [{ key: 'a' }, null] })
  })
  it.each([
    [' Name@Customer.com ', 'name@customer.com'],
    ['@customer.com', 'customer.com'],
    ['mail.customer.co.uk', 'mail.customer.co.uk'],
    ['customer', null],
    ['*@customer.com', null],
    ['a@b.com, c@d.com', null],
    ['.com', null],
    ['', null],
  ])('reads "%s" as %s', (typed, pattern) => expect(recipientPattern(typed)).toBe(pattern))
})
