import type { AiSpec } from '../../lib/toolSpec'

/** Asks the AI to draft a tool, or to change the given one. */
export async function draftWithAi(prompt: string, current?: object): Promise<AiSpec> {
  const r = await fetch('/api/tools/ai', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'draft', prompt, current }),
  })
  const j = await r.json().catch(() => ({ ok: false, error: 'No answer' }))
  if (!j.ok) throw new Error(j.error)
  return j.spec
}
