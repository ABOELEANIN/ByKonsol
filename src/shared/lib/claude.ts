/** One block of an answer from the Claude Messages API (text or tool_use). */
export type ClaudeBlock = { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }

/**
 * The input Claude gave to a tool in an API answer (the first tool_use block, or the one called `name`).
 * The tool's input_schema in the request says its shape, so the caller names it as T.
 */
export function toolUseInput<T = Record<string, unknown>>(answer: unknown, name?: string): T | undefined {
  const content = (answer as { content?: ClaudeBlock[] } | null)?.content
  const block = Array.isArray(content)
    ? content.find(c => c.type === 'tool_use' && (name === undefined || c.name === name))
    : undefined
  return block?.input as T | undefined
}
