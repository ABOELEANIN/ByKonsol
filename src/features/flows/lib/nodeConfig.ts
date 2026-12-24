import type { ListRow, NodeConfig, Rule, WNode } from '../components/flowShared'

/** What is typed between commas, or a list, without its empty parts. */
const listOf = (typed?: string | string[]) =>
  (typeof typed === 'string' ? typed.split(',') : typed || []).map(x => x.trim()).filter(Boolean)

/** The fields that have a key, with the key in one form. */
const keyedFields = (fields: ListRow[]) =>
  fields
    .filter(f => String(f.key || '').trim())
    .map(f => ({
      ...f,
      key: String(f.key)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_'),
    }))

/** Typed JSON; an empty box gives `empty`. Fails with these words when it cannot be read. */
function jsonOf<T>(typed: unknown, empty: T, problem: string) {
  const s = String(typed || '').trim()
  try {
    return s ? JSON.parse(s) : empty
  } catch {
    throw new Error(problem)
  }
}

/** What is put in order for each kind of box before it is saved. */
const TIDY: Partial<Record<WNode['kind'], (conf: NodeConfig, question: string) => NodeConfig>> = {
  DECISION: (_, question) => ({ question: question.trim() }),
  EMAIL: conf => ({ to: listOf(conf.to) }),
  WEBHOOK: ({ headers }) => ({
    headers: jsonOf(headers, {}, 'Headers must be valid JSON, e.g. {"Authorization":"Bearer …"}'),
  }),
  START: ({ sample }) => ({
    sample: typeof sample === 'string' ? jsonOf(sample, undefined, 'Sample data must be valid JSON') : sample,
  }),
  CONDITION: conf => ({ rules: (conf.rules || []).filter((r: Rule) => r.step_id && r.field_key) }),
  AI_ROUTER: conf => ({
    categories: (conf.categories || []).map(c => ({ ...c, name: String(c.name || '').trim() })).filter(c => c.name),
  }),
  AI_EXTRACT: conf => {
    const fields = keyedFields(conf.fields || [])
    // keys in Arabic letters would all become "_", and the fields would overwrite each other
    if (fields.some(f => !/[a-z0-9]/.test(String(f.key))))
      throw new Error('Write the key of each field with the letters a to z and numbers')
    return { fields }
  },
  AI_GUARD: ({ checks }) =>
    typeof checks?.words === 'string' ? { checks: { ...checks, words: listOf(checks.words) } } : {},
}
const outKey = (typed: unknown) =>
  String(typed || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'result'

/**
 * The settings of a box as they are saved: names in one form, empty lines left out, JSON read.
 * `problem` says what the person still has to correct; then nothing is saved.
 */
export function savedConfig(
  kind: WNode['kind'],
  cfg: NodeConfig,
  question: string,
): { conf: NodeConfig; problem?: undefined } | { conf?: undefined; problem: string } {
  const { headers, ...conf } = cfg
  if (conf.out_key !== undefined) conf.out_key = outKey(conf.out_key)
  try {
    return { conf: { ...conf, ...TIDY[kind]?.({ ...conf, headers }, question) } }
  } catch (e) {
    return { problem: (e as Error).message }
  }
}
