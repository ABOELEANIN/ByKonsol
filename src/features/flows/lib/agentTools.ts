// When an AI agent asks a person before it uses a tool. The database checks the same (public.fn_flow_ai_refusal).

/** Does a person have to allow this tool each time? E-mails and calls to other apps: yes, unless it was switched off. */
export const asksFirst = (tool: { type?: string; approval?: boolean }): boolean =>
  tool.type === 'email' || tool.type === 'webhook' ? tool.approval !== false : tool.approval === true

/** A workflow drawn by the AI: it may not switch the question off, only a person may. */
export function withQuestions<T extends { nodes?: unknown[] }>(spec: T): T {
  const node = (n: unknown) => {
    const config = (n as { config?: { tools?: unknown } } | null)?.config
    if (!Array.isArray(config?.tools)) return n
    const tools = config.tools.map(t => (t?.type === 'email' || t?.type === 'webhook' ? { ...t, approval: true } : t))
    return { ...(n as object), config: { ...config, tools } }
  }
  return { ...spec, nodes: spec.nodes?.map(node) }
}

/** What a person typed for the list of allowed recipients: one address or one domain in small letters, or null. */
export function recipientPattern(typed: string): string | null {
  const p = typed.trim().toLowerCase().replace(/^@/, '')
  const label = '[a-z0-9]([a-z0-9-]*[a-z0-9])?'
  return p.length <= 254 && new RegExp(`^([a-z0-9._%+-]+@)?${label}(\\.${label})+$`).test(p) ? p : null
}
