import { afterEach, describe, expect, it, vi } from 'vitest'
import { aiCost, aiCostAtMost } from '@/infra/http/aiCost'
import { askAi, askClaude, clock } from '@/infra/http/aiService'

const meter = { start: vi.fn(async () => 'u1'), done: vi.fn(async () => {}) }
afterEach(() => {
  meter.start.mockClear()
  meter.done.mockClear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
const never = (_: string, init: { signal: AbortSignal }) =>
  new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)))

describe('a question to an AI service', () => {
  it('gives up when no answer comes, in plain words', async () => {
    vi.stubGlobal('fetch', never)
    await expect(askClaude('k', {}, 20, meter)).rejects.toThrow(
      'The AI service did not answer in time. Please try again.',
    )
  })
  it('also when the answer starts but does not end', async () => {
    vi.stubGlobal('fetch', async (url: string, init: { signal: AbortSignal }) => ({ json: () => never(url, init) }))
    await expect(askAi('https://ai.example', {}, {}, 20, meter)).rejects.toThrow(/did not answer in time/)
  })
  it('does not even ask when no time is left', async () => {
    const asked = vi.fn()
    vi.stubGlobal('fetch', asked)
    await expect(askClaude('k', {}, 0, meter)).rejects.toThrow(/in time/)
    expect(asked).not.toHaveBeenCalled()
  })
  it('says why the service refused', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: { message: 'Overloaded' } }, { status: 529 }))
    await expect(askClaude('k', {}, 1000, meter)).rejects.toThrow('Overloaded')
    vi.stubGlobal('fetch', async () => new Response('<html>', { status: 502 }))
    await expect(askClaude('k', {}, 1000, meter)).rejects.toThrow('The AI service answered 502')
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('fetch failed')))
    await expect(askClaude('k', {}, 1000, meter)).rejects.toThrow('fetch failed')
  })
})

describe('what a question costs', () => {
  const body = { model: 'claude-sonnet-5-5', max_tokens: 1000 }
  const answers = (usage: object) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ usage })),
    )
  it('is written down before, with the highest price, and after, with the real one', async () => {
    answers({ input_tokens: 1000, output_tokens: 100 })
    await askClaude('k', body, 1000, meter)
    expect(meter.start).toHaveBeenCalledWith('claude-sonnet-5-5', aiCostAtMost('claude-sonnet-5-5', body))
    expect(meter.done).toHaveBeenCalledWith('u1', { input: 1000, output: 100 }, 0.003)
  })
  it('also for a service that counts in its own words', async () => {
    answers({ prompt_tokens: 1_000_000, completion_tokens: 0 })
    await askAi('https://ai.example', {}, { model: 'anthropic/claude-haiku-5.5' }, 1000, meter)
    expect(meter.done).toHaveBeenCalledWith('u1', { input: 1_000_000, output: 0 }, 0.5)
  })
  it('over the limit the AI is not asked', async () => {
    answers({})
    meter.start.mockRejectedValueOnce(new Error('The limit is reached'))
    await expect(askClaude('k', body, 1000, meter)).rejects.toThrow('The limit is reached')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('a refusal costs nothing, an answer that never came keeps the highest price', async () => {
    vi.stubGlobal('fetch', async () => Response.json({}, { status: 529 }))
    await expect(askClaude('k', body, 1000, meter)).rejects.toThrow()
    expect(meter.done).toHaveBeenCalledWith('u1', { input: 0, output: 0 }, 0)
    meter.done.mockClear()
    vi.stubGlobal('fetch', never)
    await expect(askClaude('k', body, 20, meter)).rejects.toThrow(/in time/)
    expect(meter.done).not.toHaveBeenCalled()
  })
  it.each([
    ['claude-opus-5-6', 4],
    ['claude-opus-5', 5],
    ['claude-opus-4-8', 5],
    ['claude-opus-4-1-20250805', 15],
    ['claude-sonnet-4-6', 3],
    ['claude-haiku-4-5', 1],
    ['claude-fable-5-2', 8],
    ['claude-fable-5', 10],
    ['a model of tomorrow', 15],
  ])('%s: $%d for a million tokens read', (model, usd) => {
    expect(aiCost(model, { input: 1_000_000, output: 0 })).toBe(usd)
  })
  it('at most the length of the question and the longest answer', () => {
    const long = { model: 'claude-sonnet-5-5', max_tokens: 1000, messages: 'x'.repeat(900_000) }
    expect(aiCostAtMost('claude-sonnet-5-5', long)).toBe(0.11)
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
