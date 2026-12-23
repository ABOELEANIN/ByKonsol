import { afterEach, describe, expect, it, vi } from 'vitest'
import { askAi, askClaude, clock } from '@/infra/http/aiService'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
const never = (_: string, init: { signal: AbortSignal }) =>
  new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)))

describe('a question to an AI service', () => {
  it('gives up when no answer comes, in plain words', async () => {
    vi.stubGlobal('fetch', never)
    await expect(askClaude('k', {}, 20)).rejects.toThrow('The AI service did not answer in time. Please try again.')
  })
  it('also when the answer starts but does not end', async () => {
    vi.stubGlobal('fetch', async (url: string, init: { signal: AbortSignal }) => ({ json: () => never(url, init) }))
    await expect(askAi('https://ai.example', {}, {}, 20)).rejects.toThrow(/did not answer in time/)
  })
  it('does not even ask when no time is left', async () => {
    const asked = vi.fn()
    vi.stubGlobal('fetch', asked)
    await expect(askClaude('k', {}, 0)).rejects.toThrow(/in time/)
    expect(asked).not.toHaveBeenCalled()
  })
  it('says why the service refused', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: { message: 'Overloaded' } }, { status: 529 }))
    await expect(askClaude('k', {}, 1000)).rejects.toThrow('Overloaded')
    vi.stubGlobal('fetch', async () => new Response('<html>', { status: 502 }))
    await expect(askClaude('k', {}, 1000)).rejects.toThrow('The AI service answered 502')
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('fetch failed')))
    await expect(askClaude('k', {}, 1000)).rejects.toThrow('fetch failed')
  })
})

it('a clock never gives more time than is left', () => {
  vi.useFakeTimers({ now: 0, toFake: ['Date'] })
  const time = clock(45_000)
  expect(time.upTo(25_000)).toBe(25_000)
  vi.setSystemTime(30_000)
  expect([time.left(), time.upTo(25_000)]).toEqual([15_000, 15_000])
  vi.setSystemTime(50_000)
  expect(time.upTo(25_000)).toBe(0)
})
