import type { NodeConfig, Rule, WNode } from '../components/flowShared'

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
  if (kind === 'EMAIL')
    conf.to = (typeof conf.to === 'string' ? conf.to.split(',') : conf.to || [])
      .map((x: string) => x.trim())
      .filter(Boolean)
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
  if (kind === 'AI_EXTRACT')
    conf.fields = (conf.fields || [])
      .filter(f => String(f.key || '').trim())
      .map(f => ({
        ...f,
        key: String(f.key)
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_'),
      }))
  if (kind === 'AI_GUARD' && typeof conf.checks?.words === 'string')
    conf.checks = {
      ...conf.checks,
      words: conf.checks.words
        .split(',')
        .map((w: string) => w.trim())
        .filter(Boolean),
    }
  return { conf }
}
