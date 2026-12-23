// The rules of the AI Logistics Manager page (platform owner only). No React.

export type Dash = {
  health: {
    captured_today: number
    captured_week: number
    captured_total: number
    facts_total: number
    processed_ok: number
    failed: number
    queue_depth: number
    oldest_waiting: string | null
    email: Record<string, number>
    ai_key_saved: boolean
    learn_personal_email: boolean
    recent_errors: { event: string; error: string; at: string }[]
  }
  companies: {
    id: string
    name: string
    closed: number
    shipments_seen: number
    facts: number
    benchmarks: number
    stakeholders: number
    last_learned: string | null
  }[]
  quality: {
    company: string
    scope: string
    label: string
    n: number
    mean_hours: number | null
    p90_hours: number | null
    state: 'thin' | 'volatile' | 'stable'
    anomaly: boolean
  }[]
  platform: { phase: string; min_sample: number }
  legal: {
    id: string
    title: string
    authority: string | null
    reference: string | null
    issued_on: string | null
    effective_on: string | null
    summary: string | null
    module_codes: string[]
    organization_ids: string[]
    rule_tags: string[]
    open_flags: number
    total_flags: number
    created_at: string
  }[]
  customer_companies: { id: string; name: string }[]
  modules: string[]
}

export type LegalUpdate = Dash['legal'][number]

export type AiPlan = {
  silent_until: string
  silent: boolean
  days_left: number
  retention_days: number
  all_shared_email: boolean
  email_cap: number
  ai_key_saved: boolean
  sources: string[]
  platform_benchmarks: number
  platform_ready: number
  growth: {
    month: string
    raw_events: number
    facts: number
    benchmarks: number
    emails_read: number
    companies: number
  }[]
  domains: Record<string, number>
}

/** Closed shipments an organization needs before anything learned may be used for it */
const ENOUGH = 10

/** How far the knowledge about an organization can be trusted, by its closed shipments */
export const confidence = (closed: number): 'HIGH' | 'MEDIUM' | 'LOW' =>
  closed >= 30 ? 'HIGH' : closed >= ENOUGH ? 'MEDIUM' : 'LOW'

/** How many closed shipments are still missing; 0 = ready */
export const stillNeeded = (closed: number) => Math.max(0, ENOUGH - closed)

/** A duration in hours, or in days from two days on */
export const hrs = (h: number | null) => (h == null ? '—' : h >= 48 ? `${(h / 24).toFixed(1)} d` : `${h.toFixed(1)} h`)

/** Days of the silent plan */
const PLAN_DAYS = 731

/** How much of the silent plan is over, in percent */
export const planDone = (daysLeft: number) => (Math.max(0, Math.min(PLAN_DAYS, PLAN_DAYS - daysLeft)) / PLAN_DAYS) * 100

/** The words of a text separated by commas */
export const tagsOf = (text: string) =>
  text
    .split(',')
    .map(t => t.trim())
    .filter(Boolean)

/** The list with the entry added, or taken out when it was in it */
export const toggled = (list: string[], v: string) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])

/** Authority, reference and first day of a legal update in one line */
export const legalLine = (u: Pick<LegalUpdate, 'authority' | 'reference' | 'effective_on'>) =>
  [u.authority, u.reference, u.effective_on && `effective ${u.effective_on}`].filter(Boolean).join('  ·  ') ||
  'no reference'
