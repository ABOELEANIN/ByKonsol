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

/**
 * The settings of a box as they are saved: names in one form, empty lines left out, JSON read.
 * `problem` says what the person still has to correct; then nothing is saved.
 */
export function savedConfig(
  kind: WNode['kind'],
  cfg: NodeConfig,
  question: string,
): { conf: NodeConfig; problem?: undefined } | { conf?: undefined; problem: string } {
  const conf = { ...cfg }
  if (kind === 'DECISION') conf.question = question.trim()
  if (kind === 'EMAIL') conf.to = listOf(conf.to)
  if (kind === 'WEBHOOK') {
    try {
      conf.headers = String(conf.headers || '').trim() ? JSON.parse(String(conf.headers)) : {}
    } catch {
      return { problem: 'Headers must be valid JSON, e.g. {"Authorization":"Bearer …"}' }
    }
  } else delete conf.headers
  if (kind === 'START' && typeof conf.sample === 'string') {
    try {
      conf.sample = conf.sample.trim() ? JSON.parse(conf.sample) : undefined
    } catch {
      return { problem: 'Sample data must be valid JSON' }
    }
  }
  if (kind === 'CONDITION') conf.rules = (conf.rules || []).filter((r: Rule) => r.step_id && r.field_key)
  if (conf.out_key !== undefined)
    conf.out_key =
      String(conf.out_key || '')
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'result'
  if (kind === 'AI_ROUTER')
    conf.categories = (conf.categories || [])
      .filter(c => String(c.name || '').trim())
      .map(c => ({ ...c, name: String(c.name).trim() }))
  if (kind === 'AI_EXTRACT') {
    conf.fields = keyedFields(conf.fields || [])
    // keys in Arabic letters would all become "_", and the fields would overwrite each other
    if (conf.fields.some(f => !/[a-z0-9]/.test(String(f.key))))
      return { problem: 'Write the key of each field with the letters a to z and numbers' }
  }
  if (kind === 'AI_GUARD' && typeof conf.checks?.words === 'string')
    conf.checks = { ...conf.checks, words: listOf(conf.checks.words) }
  return { conf }
}
