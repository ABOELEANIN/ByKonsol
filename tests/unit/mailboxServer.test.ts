// The mailboxes that come with the inbox page: they never hold the page up, and never break it.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { myMailboxes } from '@/features/messaging/mailboxServer'

const server = vi.hoisted(() => ({ signedIn: vi.fn(), boxes: vi.fn() }))
vi.mock('@/infra/session/user', () => ({ getSignedIn: server.signedIn }))
vi.mock('@/features/messaging/data/messaging', () => ({ emailMyMailboxes: server.boxes }))

beforeEach(() => {
  vi.useFakeTimers()
  server.signedIn.mockResolvedValue({ supabase: 'the person' })
})
afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

it('brings the mailboxes of the signed-in person', async () => {
  server.boxes.mockResolvedValue({ data: [{ mailbox_id: 'a' }], error: null })
  expect(await myMailboxes()).toEqual([{ mailbox_id: 'a' }])
  expect(server.boxes).toHaveBeenCalledWith('the person')
  expect(vi.getTimerCount()).toBe(0)
})

it('leaves the question to the browser after a refusal, a failure or a long wait', async () => {
  server.boxes.mockResolvedValue({ data: null, error: { message: 'Not allowed' } })
  expect(await myMailboxes()).toBeUndefined()
  server.signedIn.mockRejectedValueOnce(new Error('no answer'))
  expect(await myMailboxes()).toBeUndefined()
  server.boxes.mockReturnValue(new Promise(() => {}))
  const waiting = myMailboxes()
  await vi.advanceTimersByTimeAsync(800)
  expect(await waiting).toBeUndefined()
})
