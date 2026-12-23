import { errorText } from '@/shared/lib/format'

// Every question to an AI service goes through here: it always has a time limit, so a route answers (or takes its
// fallback) before the server stops it. A route stops after its maxDuration without a word, and what it did is lost.

type Obj = Record<string, unknown>
/** One block of a Claude message (text, tool_use, tool_result or document). */
export type ClaudeBlock = {
  type: string
  text?: string
  id?: string
  name?: string
  input?: Obj
  [k: string]: unknown
}
export type ClaudeAnswer = {
  content?: ClaudeBlock[]
  stop_reason?: string
  usage?: { input_tokens?: number; output_tokens?: number }
}

const LATE = 'The AI service did not answer in time. Please try again.'

/** How much of `total` milliseconds is left, and the time for one call: at most `most`, never more than what is left. */
export function clock(total: number) {
  const end = Date.now() + total
  const left = () => Math.max(0, end - Date.now())
  return { left, upTo: (most: number) => Math.min(most, left()) }
}
export type Clock = ReturnType<typeof clock>

/** Sends a question to an AI service and gives its JSON answer. Throws in plain words: no answer in time, or a refusal. */
export async function askAi<T = Obj>(url: string, headers: Record<string, string>, body: Obj, ms: number): Promise<T> {
  let r: Response
  let j: { error?: { message?: string } } | null
  try {
    if (ms < 1) throw new DOMException(LATE, 'TimeoutError')
    r = await fetch(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ms),
    })
    // the limit covers the whole answer, not only its first byte
    j = await r.json().catch(e => {
      if (e?.name === 'TimeoutError') throw e
      return null
    })
  } catch (e) {
    throw new Error((e as Error)?.name === 'TimeoutError' ? LATE : errorText(e))
  }
  if (!r.ok) throw new Error(j?.error?.message || `The AI service answered ${r.status}`)
  return (j || {}) as T
}

/** One question to Claude (the Anthropic Messages API) with the key that is saved in the app. */
export const askClaude = (key: string, body: Obj, ms: number) =>
  askAi<ClaudeAnswer>(
    'https://api.anthropic.com/v1/messages',
    { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body,
    ms,
  )
