'use client'
import { Fragment, useMemo } from 'react'
import { C, Empty, exo, mono, orb } from '@/shared/ui/kit'
import { dayText, momentText } from '@/shared/lib/when'

// Page fills the window; cards flow into as many columns as fit (one on phones, two or more on wide screens).
export const PAGE: React.CSSProperties = { padding: 'clamp(14px, 2.2vw, 32px)', width: '100%', boxSizing: 'border-box' }

export const GRID: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 20 }

export const WIDE: React.CSSProperties = { gridColumn: '1 / -1' }

export const GRID_CSS = '.ai-grid > * { min-width: 0 }'

/**
 * One record of the legal intelligence screens, as the public.fn_legal_* functions return it in JSON: an
 * instrument, change, signal, question, deadline, source, search query, run, activity line or inbox item.
 * The fields are typed as the screens read them; a record of one kind leaves the other kinds' fields empty.
 */
export type LegalRow = {
  id: number
  at: string
  authoritative_lang: string
  cadence: string
  claim: string
  confidence: string
  content: string
  coverage: string
  created_at: string
  definition: string
  detail: string
  domain: string
  due_date: string
  effective_date: string
  file_name: string
  filter: string
  find: string
  finished_at: string
  first_seen: string
  gazette_date: string
  gazette_issue: string
  inst_id: string
  issuing_body: string
  kind: string
  label: string
  last_fetch_at: string
  last_success_at: string
  last_verified: string
  mode: string
  name: string
  next_check_at: string
  notes: string
  numbers: string
  outcome: string
  owner_added: string
  query: string
  question: string
  rank: string
  replace: string
  requested_at: string
  result: string
  seen_at: string
  source_tier: string
  source_url: string
  started_at: string
  state: string
  status: string
  step: string
  summary: string
  term_ar: string
  term_en: string
  term_fr: string
  tier: string
  title: string
  title_ar: string
  title_en: string
  title_fr: string
  to: string
  type: string
  uploaded_at: string
  url: string
  what: string
  would_answer: string
  would_confirm: string
  depth: number
  depth2: number
  depth2_added: number
  failures: number
  full_text: number
  glossary_count: number
  hits: number
  in_force: number
  in_force_full_text: number
  items_added: number
  length: number
  n: number
  phase: number
  registered: number
  searches: number
  signals_open: number
  signals_resolved: number
  sources_polled: number
  total: number
  tries: number
  year: number
  active: boolean
  retired: boolean
  /** a source's languages (list) or a search query's language (one code) */
  lang: string[] | string
  domain_tags: string[] | null
  source_urls: string[] | null
  amends: string[] | null
  amended_by: string[] | null
  repeals: string[] | null
  repealed_by: string[] | null
  map: Record<string, unknown> | null
  value: unknown
  /** an instrument's note (object) or a search query's note (text) */
  note: string | { body_md: string } | null
  run: Partial<LegalRow> | null
  current: LegalRow
  changes: LegalRow[]
  history: LegalRow[]
  activity: LegalRow[]
  rows: LegalRow[]
}

/** Counts on the KNOWLEDGE BASE card. */
/** A source's languages as a list. */
export const langList = (v: LegalRow['lang'] | null | undefined): string[] => (Array.isArray(v) ? v : v ? [v] : [])

export type LegalTotals = Record<string, number>

/** Where the background fill of the registry is now. */
export type LegalState = { backfill?: { phase?: number; year?: number; type?: string } | null }

export type Dash = {
  seen_at: string | null
  since: LegalRow[]
  deadlines: LegalRow[]
  totals: LegalTotals
  state: LegalState
  phases: {
    phase: number
    label: string
    from: number
    to: number
    registered: number
    full_text: number
    estimate: { total?: number; basis?: string } | null
  }[]
  domains: { domain: string; registered: number; in_force: number; in_force_full_text: number; full_text: number }[]
  heatmap: { year: number; type: string; n: number }[]
  growth: LegalRow[]
  changes: LegalRow[]
  signals: LegalRow[]
  questions: LegalRow[]
  gaps: LegalRow[]
  sources: LegalRow[]
  runs: LegalRow[]
  queries: LegalRow[]
  inbox: LegalRow[]
  glossary_count: number
  topics_count: number
}

export const DOMAIN_NAMES: Record<string, string> = {
  P1: 'Customs, tariff & origin',
  P2: 'Zones (SCZone, free & investment)',
  P3: 'Trade registration & standards',
  P4: 'Transport, ports & maritime',
  P5: 'Tax affecting trade',
  P6: 'Other',
}

export const STATUS_COLOR: Record<string, string> = {
  in_force: C.green,
  amended: C.blue,
  partly_repealed: C.amber,
  repealed: C.red,
  suspended: C.orange,
  unknown_in_force: C.faint,
  draft: C.purple,
  proposed: C.purple,
  passed: C.indigo,
  published: C.indigo,
}

export const TIER_COLOR: Record<string, string> = { A: C.green, B: C.blue, C: C.amber, D: C.red }

export const when = (t: string | null | undefined) => (t ? momentText(t) : '—')

export const day = (t: string | null | undefined) =>
  t ? dayText(t, undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'

export const daysTo = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86400000)

export const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—')

export function Stat({
  label,
  value,
  note,
  color = C.text,
}: {
  label: string
  value: string | number
  note?: string
  color?: string
}) {
  return (
    <div style={{ padding: '14px 16px', borderInlineEnd: `1px solid ${C.border}`, minWidth: 130, flex: '1 1 130px' }}>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{label}</div>
      <div style={{ fontFamily: orb, fontSize: 20, color, marginTop: 6 }}>{value}</div>
      {note && <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 4 }}>{note}</div>}
    </div>
  )
}

export const Row = ({ children }: { children: React.ReactNode }) => (
  <div
    style={{
      padding: '10px 16px',
      borderBottom: `1px solid ${C.border}`,
      display: 'flex',
      gap: 12,
      alignItems: 'center',
      flexWrap: 'wrap',
      fontFamily: exo,
      fontSize: 13,
      color: C.sec,
    }}
  >
    {children}
  </div>
)

export const Link = ({ href, children }: { href?: string; children?: React.ReactNode }) =>
  href ? (
    <a href={href} target="_blank" rel="noreferrer noopener" style={{ color: C.blue, wordBreak: 'break-all' }}>
      {children || href}
    </a>
  ) : null

export function Heatmap({ cells }: { cells: Dash['heatmap'] }) {
  const types = useMemo(() => Array.from(new Set(cells.map(c => c.type))).sort(), [cells])
  const now = new Date().getFullYear()
  const years = useMemo(() => Array.from({ length: now - 1952 + 1 }, (_, i) => now - i), [now])
  const max = Math.max(1, ...cells.map(c => c.n))
  const at = (y: number, t: string) => cells.find(c => c.year === y && c.type === t)?.n || 0
  if (types.length === 0)
    return <Empty>NOTHING REGISTERED YET · THE GRID FILLS 1952 → {now} AS THE AGENT BACKFILLS</Empty>
  return (
    <div style={{ overflowX: 'auto', padding: '12px 16px' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `90px repeat(${years.length}, minmax(10px, 1fr))`,
          gap: 2,
          alignItems: 'center',
        }}
      >
        <span />
        {years.map(y => (
          <span
            key={y}
            style={{
              fontFamily: mono,
              fontSize: 9,
              color: C.faint,
              writingMode: 'vertical-rl',
              transform: 'rotate(180deg)',
              height: 30,
            }}
          >
            {y % 5 === 0 ? y : ''}
          </span>
        ))}
        {types.map(t => (
          <Fragment key={t}>
            <span style={{ fontFamily: mono, fontSize: 11, color: C.sec }}>{t}</span>
            {years.map(y => {
              const n = at(y, t)
              return (
                <span
                  key={y}
                  title={`${t} ${y}: ${n}`}
                  style={{
                    width: '100%',
                    aspectRatio: '1',
                    maxHeight: 22,
                    borderRadius: 2,
                    background: n
                      ? `color-mix(in srgb, ${C.purple} ${20 + Math.round((n / max) * 80)}%, transparent)`
                      : C.border,
                  }}
                />
              )
            })}
          </Fragment>
        ))}
      </div>
    </div>
  )
}

export function Growth({ points }: { points: LegalRow[] }) {
  if (points.length < 2) return <Empty>THE GROWTH LINE STARTS AFTER THE SECOND RUN</Empty>
  const W = 640,
    H = 120,
    max = Math.max(1, ...points.map(p => Number(p.registered) || 0))
  const xy = (k: 'registered' | 'depth2') =>
    points.map((p, i) => `${(i / (points.length - 1)) * W},${H - ((Number(p[k]) || 0) / max) * H}`).join(' ')
  return (
    <div style={{ padding: '12px 16px' }}>
      <svg
        viewBox={`0 0 ${W} ${H + 4}`}
        style={{ width: '100%', height: 'auto', maxHeight: 260 }}
        preserveAspectRatio="none"
        role="img"
        aria-label="Registry and full-text growth"
      >
        <polyline points={xy('registered')} fill="none" stroke={C.purple} strokeWidth={2} />
        <polyline points={xy('depth2')} fill="none" stroke={C.green} strokeWidth={2} />
      </svg>
      <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, display: 'flex', gap: 16 }}>
        <span>
          <span style={{ color: C.purple }}>■</span> registered
        </span>
        <span>
          <span style={{ color: C.green }}>■</span> full-text notes
        </span>
        <span>
          {day(points[0].at)} → {day(points[points.length - 1].at)}
        </span>
      </div>
    </div>
  )
}
