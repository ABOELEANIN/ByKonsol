'use client'
import type { Db } from '@/infra/supabase/types'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import {
  aiManagerSet,
  aiManagerStatus,
  learnDashboard,
  learnLegalAdd,
  learnLegalFlags,
  learnLegalReview,
  learnSetPersonal,
} from '../../data/platform'
import { AiManagerTabs } from './AiManagerTabs'
import { AiKeyPanel } from './AiKeyPanel'
import {
  Badge,
  Btn,
  C,
  Drawer,
  Empty,
  Field,
  Input,
  PageHeader,
  Panel,
  Td,
  Th,
  errMsg,
  exo,
  mono,
  orb,
  useToast,
} from '@/shared/ui/kit'

// Page fills the window; cards flow into as many columns as fit (one on phones, two or more on wide screens).
const PAGE: React.CSSProperties = { padding: 'clamp(14px, 2.2vw, 32px)', width: '100%', boxSizing: 'border-box' }
const GRID: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 20 }
const WIDE: React.CSSProperties = { gridColumn: '1 / -1' }
const GRID_CSS = '.ai-grid > * { min-width: 0 }'

type Dash = {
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
    company_ids: string[]
    rule_tags: string[]
    open_flags: number
    total_flags: number
    created_at: string
  }[]
  client_companies: { id: string; name: string }[]
  modules: string[]
}

const confidence = (closed: number) =>
  closed >= 30
    ? { label: 'HIGH', color: C.green }
    : closed >= 10
      ? { label: 'MEDIUM', color: C.amber }
      : { label: 'LOW', color: C.faint }
const when = (t: string | null) => (t ? new Date(t).toLocaleString() : '—')
const hrs = (h: number | null) => (h == null ? '—' : h >= 48 ? `${(h / 24).toFixed(1)} d` : `${h.toFixed(1)} h`)

function Stat({
  label,
  value,
  color = C.text,
  note,
}: {
  label: string
  value: string | number
  color?: string
  note?: string
}) {
  return (
    <div style={{ padding: '14px 16px', borderRight: `1px solid ${C.border}`, minWidth: 140, flex: '1 1 140px' }}>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>{label}</div>
      <div style={{ fontFamily: orb, fontSize: 20, color, marginTop: 6 }}>{value}</div>
      {note && <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginTop: 4 }}>{note}</div>}
    </div>
  )
}

type Ai = {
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

function SilentPlan({ supabase, flash }: { supabase: Db; flash: (m: string, ok?: boolean) => void }) {
  const [a, setA] = useState<Ai | null>(null)
  const [cap, setCap] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await aiManagerStatus(supabase)
    if (!error) {
      setA(data as Ai)
      setCap(String((data as Ai).email_cap))
    }
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  if (!a) return null
  const save = async (all: boolean | null, c: number | null) => {
    const { error } = await aiManagerSet(supabase, { p_all_shared_email: all, p_email_cap: c })
    if (error) flash(errMsg(error), false)
    else {
      flash('Saved')
      load()
    }
  }
  const until = new Date(a.silent_until)
  const total = 731,
    done = Math.max(0, Math.min(total, total - a.days_left))
  return (
    <Panel title="SILENT LEARNING PLAN · 2 YEARS">
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Badge color={a.silent ? C.purple : C.green}>{a.silent ? '🔇 SILENT' : 'SILENCE ENDED'}</Badge>
          <span style={{ fontFamily: exo, fontSize: 14, color: C.text }}>
            Learning only, until{' '}
            <b>{until.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</b> ·{' '}
            {a.days_left} days left
          </span>
        </div>
        <div style={{ height: 8, background: C.border, borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ width: `${(done / total) * 100}%`, height: '100%', background: C.purple }} />
        </div>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
          Nothing learned is shown, suggested or sent to any organization or user while silent. It watches, records and
          builds knowledge only; any future feature that would use it must pass the silence check first.
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            borderTop: `1px solid ${C.border}`,
            borderBottom: `1px solid ${C.border}`,
          }}
        >
          <Stat label="SOURCES WATCHED" value={a.sources.length} note="portal tables recorded on every change" />
          <Stat label="RAW HISTORY KEPT" value={`${a.retention_days} d`} note="the whole 2-year window" />
          <Stat
            label="CROSS-ORGANIZATION BENCHMARKS"
            value={a.platform_benchmarks}
            note={`${a.platform_ready} ready (3+ organizations)`}
          />
          <Stat
            label="KNOWLEDGE AREAS"
            value={Object.keys(a.domains).length}
            note={
              Object.entries(a.domains)
                .map(([k, v]) => `${k} ${v}`)
                .join(' · ') || 'none yet'
            }
          />
        </div>
        <div
          style={{
            display: 'flex',
            gap: 14,
            alignItems: 'center',
            flexWrap: 'wrap',
            fontFamily: exo,
            fontSize: 13,
            color: C.sec,
          }}
        >
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={a.all_shared_email} onChange={e => save(e.target.checked, null)} />
            Read every shared-mailbox email (not only shipment-linked)
          </label>
          <span>Daily limit</span>
          <Input
            value={cap}
            onChange={e => setCap(e.target.value.replace(/[^0-9]/g, ''))}
            style={{ width: 80, padding: '4px 8px', fontSize: 13 }}
          />
          <Btn small variant="ghost" onClick={() => save(null, Number(cap || 0))}>
            SAVE
          </Btn>
          {!a.ai_key_saved && <Badge color={C.amber}>AI KEY NOT SAVED · EMAIL READING WAITS</Badge>}
        </div>
        {a.growth.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>MONTH</Th>
                <Th>RAW EVENTS</Th>
                <Th>FACTS</Th>
                <Th>BENCHMARKS</Th>
                <Th>EMAILS READ</Th>
                <Th>ORGANIZATIONS</Th>
              </tr>
            </thead>
            <tbody>
              {a.growth.map(g => (
                <tr key={g.month}>
                  <Td>{g.month}</Td>
                  <Td>{g.raw_events}</Td>
                  <Td>{g.facts}</Td>
                  <Td>{g.benchmarks}</Td>
                  <Td>{g.emails_read}</Td>
                  <Td>{g.companies}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em' }}>
          WATCHING: {a.sources.join(' · ').toUpperCase()}
        </div>
      </div>
    </Panel>
  )
}

export default function LearningClient() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const [d, setD] = useState<Dash | null>(null)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState(false)
  const [flagsFor, setFlagsFor] = useState<Dash['legal'][number] | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await learnDashboard(supabase)
    if (error) setErr(errMsg(error))
    else {
      setD(data as Dash)
      setErr('')
    }
  }, [supabase])
  useEffect(() => {
    load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [load])

  if (err)
    return (
      <div style={{ padding: 32 }}>
        <Empty>{err}</Empty>
      </div>
    )
  if (!d)
    return (
      <div style={{ padding: 32 }}>
        <Empty>LOADING…</Empty>
      </div>
    )
  const h = d.health
  const emailTotal = Object.values(h.email || {}).reduce((a, b) => a + b, 0)

  return (
    <div style={PAGE}>
      <style dangerouslySetInnerHTML={{ __html: GRID_CSS }} />
      <PageHeader
        kicker="PLATFORM OWNER ONLY"
        title="AI LOGISTICS MANAGER"
        sub="SILENT FOR 2 YEARS · LEARNING ONLY · NOTHING ON THIS PAGE IS SHOWN TO ANY CUSTOMER"
        right={
          <Btn variant="ghost" onClick={load}>
            REFRESH
          </Btn>
        }
      />
      <AiManagerTabs active="learning" />

      <div className="ai-grid" style={GRID}>
        <div style={WIDE}>
          <SilentPlan supabase={supabase} flash={flash} />
        </div>

        <AiKeyPanel supabase={supabase} flash={flash} />

        <Panel title="LEARNING HEALTH" style={WIDE}>
          <div style={{ display: 'flex', flexWrap: 'wrap' }}>
            <Stat label="EVENTS TODAY" value={h.captured_today} />
            <Stat label="THIS WEEK" value={h.captured_week} />
            <Stat label="RAW EVENTS KEPT" value={h.captured_total} note="raw events are kept 90 days" />
            <Stat label="FACTS LEARNED" value={h.facts_total} color={C.blue} />
            <Stat label="FAILED" value={h.failed} color={h.failed ? C.red : C.text} />
            <Stat
              label="QUEUE DEPTH"
              value={h.queue_depth}
              color={h.queue_depth > 500 ? C.amber : C.text}
              note={h.oldest_waiting ? `oldest ${when(h.oldest_waiting)}` : 'empty — all caught up'}
            />
          </div>
          <div
            style={{
              padding: '10px 16px',
              borderTop: `1px solid ${C.border}`,
              display: 'flex',
              gap: 10,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
              EMAIL READING
            </span>
            {emailTotal === 0 ? (
              <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No shipment-linked emails yet</span>
            ) : (
              Object.entries(h.email).map(([k, v]) => (
                <Badge key={k} color={k === 'done' ? C.green : k === 'error' ? C.red : C.amber}>
                  {k.toUpperCase()} {v}
                </Badge>
              ))
            )}
            <span
              style={{
                marginLeft: 'auto',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontFamily: exo,
                fontSize: 13,
                color: C.sec,
              }}
            >
              <input
                type="checkbox"
                checked={h.learn_personal_email}
                onChange={async e => {
                  const { error } = await learnSetPersonal(supabase, { p_on: e.target.checked })
                  if (error) flash(errMsg(error), false)
                  else load()
                }}
              />
              Learn from personal emails that users link to shipments
            </span>
            {!h.ai_key_saved && (
              <span style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
                Waiting: no AI key saved — emails queue until one is added in AI SETTINGS.
              </span>
            )}
          </div>
          {h.recent_errors.length > 0 && (
            <div style={{ borderTop: `1px solid ${C.border}`, padding: '10px 16px' }}>
              {h.recent_errors.map((e, i) => (
                <div key={i} style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
                  {e.event} · {e.error} <span style={{ color: C.faint }}>({when(e.at)})</span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="ORGANIZATION BRAINS" style={WIDE}>
          {d.companies.length === 0 ? (
            <Empty>NO CLIENT ORGANIZATIONS</Empty>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <Th>ORGANIZATION</Th>
                    <Th>CONFIDENCE</Th>
                    <Th>SHIPMENTS CLOSED</Th>
                    <Th>SHIPMENTS SEEN</Th>
                    <Th>FACTS</Th>
                    <Th>BENCHMARKS</Th>
                    <Th>EXTERNAL ORGANIZATION PROFILES</Th>
                    <Th>READY FOR WHISPERS</Th>
                    <Th>LAST LEARNED</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.companies.map(c => {
                    const cf = confidence(c.closed)
                    return (
                      <tr key={c.id}>
                        <Td style={{ color: C.text }}>{c.name}</Td>
                        <Td>
                          <Badge color={cf.color}>{cf.label}</Badge>
                        </Td>
                        <Td>{c.closed}</Td>
                        <Td>{c.shipments_seen}</Td>
                        <Td>{c.facts}</Td>
                        <Td>{c.benchmarks}</Td>
                        <Td>{c.stakeholders}</Td>
                        <Td>
                          {c.closed >= 10 ? (
                            <Badge color={C.green}>YES</Badge>
                          ) : (
                            <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
                              needs {10 - c.closed} more
                            </span>
                          )}
                        </Td>
                        <Td style={{ fontFamily: mono, fontSize: 12 }}>{when(c.last_learned)}</Td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div
            style={{
              padding: '8px 16px',
              fontFamily: exo,
              fontSize: 13,
              color: C.faint,
              borderTop: `1px solid ${C.border}`,
            }}
          >
            Confidence: LOW under 10 closed shipments · MEDIUM 10–29 · HIGH 30+. Nothing is ever shown to an
            organization below 10.
          </div>
        </Panel>

        <Panel title="LEARNING QUALITY · PROCESS TIMINGS" style={WIDE}>
          {d.quality.length === 0 ? (
            <Empty>NO TIMINGS LEARNED YET · THEY APPEAR AS STEPS AND SHIPMENTS FINISH</Empty>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <Th>ORGANIZATION</Th>
                    <Th>WHAT</Th>
                    <Th>SAMPLES</Th>
                    <Th>TYPICAL</Th>
                    <Th>SLOW (P90)</Th>
                    <Th>STATE</Th>
                    <Th></Th>
                  </tr>
                </thead>
                <tbody>
                  {d.quality.map((q, i) => (
                    <tr key={i}>
                      <Td>{q.company}</Td>
                      <Td style={{ color: C.text }}>
                        {q.label} <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{q.scope}</span>
                      </Td>
                      <Td>{q.n}</Td>
                      <Td>{hrs(q.mean_hours)}</Td>
                      <Td>{hrs(q.p90_hours)}</Td>
                      <Td>
                        <Badge color={q.state === 'stable' ? C.green : q.state === 'volatile' ? C.amber : C.faint}>
                          {q.state.toUpperCase()}
                        </Badge>
                      </Td>
                      <Td>{q.anomaly && <Badge color={C.red}>ANOMALY · CHECK</Badge>}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div
            style={{
              padding: '8px 16px',
              fontFamily: exo,
              fontSize: 13,
              color: C.faint,
              borderTop: `1px solid ${C.border}`,
            }}
          >
            THIN = under 10 samples, never surfaced. VOLATILE = still swinging, keep learning. ANOMALY = a recent value
            is over 3× the usual slow case.
          </div>
        </Panel>

        <Panel title="PLATFORM INTELLIGENCE · CROSS-ORGANIZATION">
          <div style={{ padding: '14px 16px', fontFamily: exo, fontSize: 14, color: C.sec }}>
            {d.platform.phase}. When switched on, a lane or HS pattern appears only after {d.platform.min_sample}{' '}
            anonymised shipments from different organizations.
          </div>
        </Panel>

        <Panel
          title="LEGAL & REGULATORY UPDATES"
          right={
            <span style={{ display: 'flex', gap: 8 }}>
              <a href="/platform/learning/legal" style={{ textDecoration: 'none' }}>
                <Btn small variant="ghost">
                  OPEN LEGAL INTELLIGENCE
                </Btn>
              </a>
              <Btn small onClick={() => setAdding(true)}>
                LOG AN UPDATE
              </Btn>
            </span>
          }
        >
          {d.legal.length === 0 ? (
            <Empty>NO UPDATES LOGGED · LOG A NEW CBE CIRCULAR, DECREE OR LAW AMENDMENT</Empty>
          ) : (
            d.legal.map(u => (
              <div
                key={u.id}
                style={{
                  padding: '12px 16px',
                  borderBottom: `1px solid ${C.border}`,
                  display: 'flex',
                  gap: 14,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: '1 1 320px' }}>
                  <div style={{ fontFamily: exo, fontSize: 14, color: C.text }}>{u.title}</div>
                  <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 3 }}>
                    {[u.authority, u.reference, u.effective_on && `effective ${u.effective_on}`]
                      .filter(Boolean)
                      .join('  ·  ') || 'no reference'}
                  </div>
                  {u.summary && (
                    <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 4 }}>{u.summary}</div>
                  )}
                  <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                    {(u.module_codes.length ? u.module_codes : ['ALL MODULES']).map(m => (
                      <Badge key={m} color={C.indigo}>
                        {m}
                      </Badge>
                    ))}
                    {u.company_ids.length > 0 && <Badge color={C.purple}>{u.company_ids.length} ORGANIZATIONS</Badge>}
                    {u.rule_tags.map(t => (
                      <Badge key={t}>{t}</Badge>
                    ))}
                  </div>
                </div>
                <Badge color={u.open_flags ? C.amber : C.green}>
                  {u.open_flags} OPEN / {u.total_flags} FLAGGED
                </Badge>
                {u.total_flags > 0 && (
                  <Btn small variant="ghost" onClick={() => setFlagsFor(u)}>
                    SHIPMENTS
                  </Btn>
                )}
              </div>
            ))
          )}
        </Panel>
      </div>

      {adding && (
        <LegalDrawer
          d={d}
          onClose={() => setAdding(false)}
          onSaved={n => {
            setAdding(false)
            flash(`Logged · ${n} open shipment(s) flagged for review`)
            load()
          }}
        />
      )}
      {flagsFor && (
        <FlagsDrawer
          u={flagsFor}
          onClose={() => {
            setFlagsFor(null)
            load()
          }}
        />
      )}
      {toast}
    </div>
  )
}

function LegalDrawer({ d, onClose, onSaved }: { d: Dash; onClose: () => void; onSaved: (flagged: number) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [f, setF] = useState({
    title: '',
    authority: '',
    reference: '',
    issued: '',
    effective: '',
    summary: '',
    tags: '',
  })
  const [mods, setMods] = useState<string[]>([])
  const [cos, setCos] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter(x => x !== v) : [...list, v])
  const chip = (on: boolean) =>
    ({
      fontFamily: mono,
      fontSize: 12,
      padding: '4px 9px',
      borderRadius: 4,
      cursor: 'pointer',
      border: `1px solid ${on ? C.blue : C.border}`,
      background: on ? 'rgba(56,189,248,0.12)' : 'transparent',
      color: on ? C.blue : C.sec,
    }) as const
  const save = async () => {
    setBusy(true)
    setErr('')
    const { data, error } = await learnLegalAdd(supabase, {
      p_title: f.title,
      p_authority: f.authority,
      p_reference: f.reference,
      p_issued: f.issued || null,
      p_effective: f.effective || null,
      p_summary: f.summary,
      p_modules: mods,
      p_companies: cos,
      p_tags: f.tags
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
    })
    setBusy(false)
    if (error) setErr(errMsg(error))
    else onSaved(data?.flagged || 0)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="LEGAL & REGULATORY"
      title="Log a new update"
      width={560}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            CANCEL
          </Btn>
          <Btn onClick={save} disabled={!f.title.trim() || busy}>
            {busy ? 'SAVING…' : 'LOG & FLAG SHIPMENTS'}
          </Btn>
        </>
      }
    >
      <Field label="TITLE" required>
        <Input
          value={f.title}
          onChange={e => setF({ ...f, title: e.target.value })}
          placeholder="CBE circular on import documentary collections"
        />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Field label="AUTHORITY">
          <Input
            value={f.authority}
            onChange={e => setF({ ...f, authority: e.target.value })}
            placeholder="CBE, Customs Authority, Ministry…"
          />
        </Field>
        <Field label="REFERENCE">
          <Input
            value={f.reference}
            onChange={e => setF({ ...f, reference: e.target.value })}
            placeholder="Decree / circular number"
          />
        </Field>
        <Field label="ISSUED ON">
          <Input type="date" value={f.issued} onChange={e => setF({ ...f, issued: e.target.value })} />
        </Field>
        <Field label="EFFECTIVE FROM">
          <Input type="date" value={f.effective} onChange={e => setF({ ...f, effective: e.target.value })} />
        </Field>
      </div>
      <Field label="WHAT CHANGES">
        <textarea
          value={f.summary}
          onChange={e => setF({ ...f, summary: e.target.value })}
          rows={4}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: C.bg,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: '9px 12px',
            color: C.text,
            fontFamily: exo,
            fontSize: 14,
          }}
        />
      </Field>
      <Field label="RULE TAGS (COMMA SEPARATED)">
        <Input
          value={f.tags}
          onChange={e => setF({ ...f, tags: e.target.value })}
          placeholder="ACI, form 4, drawback"
        />
      </Field>
      <div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em', marginBottom: 6 }}>
          MODULES AFFECTED (NONE = ALL)
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {d.modules.map(m => (
            <span key={m} onClick={() => toggle(mods, setMods, m)} style={chip(mods.includes(m))}>
              {m}
            </span>
          ))}
        </div>
      </div>
      <div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em', marginBottom: 6 }}>
          ORGANIZATIONS AFFECTED (NONE = ALL CLIENTS)
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {d.client_companies.map(c => (
            <span key={c.id} onClick={() => toggle(cos, setCos, c.id)} style={chip(cos.includes(c.id))}>
              {c.name}
            </span>
          ))}
        </div>
      </div>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
        Saving flags every open shipment that matches, so you can review them one by one. Customers are not notified.
      </div>
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
    </Drawer>
  )
}

function FlagsDrawer({ u, onClose }: { u: Dash['legal'][number]; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [rows, setRows] = useState<
    { shipment_id: string; reference: string; company: string; status: string }[] | null
  >(null)
  const load = useCallback(async () => {
    const { data } = await learnLegalFlags(supabase, { p_update: u.id })
    setRows(data || [])
  }, [supabase, u.id])
  useEffect(() => {
    load()
  }, [load])
  const mark = async (s: string, reviewed: boolean) => {
    await learnLegalReview(supabase, { p_update: u.id, p_shipment: s, p_reviewed: reviewed })
    load()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="FLAGGED SHIPMENTS"
      title={u.title}
      width={560}
      footer={
        <Btn variant="ghost" onClick={onClose}>
          CLOSE
        </Btn>
      }
    >
      {!rows ? (
        <Empty>LOADING…</Empty>
      ) : rows.length === 0 ? (
        <Empty>NONE</Empty>
      ) : (
        rows.map(r => (
          <div
            key={r.shipment_id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              borderBottom: `1px solid ${C.border}`,
              padding: '8px 0',
            }}
          >
            <div style={{ flex: 1 }}>
              <a href={`/shipments/${r.shipment_id}`} style={{ fontFamily: exo, fontSize: 14, color: C.blue }}>
                {r.reference}
              </a>
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{r.company}</div>
            </div>
            {r.status === 'open' ? (
              <Btn small onClick={() => mark(r.shipment_id, true)}>
                MARK REVIEWED
              </Btn>
            ) : (
              <Btn small variant="ghost" onClick={() => mark(r.shipment_id, false)}>
                REOPEN
              </Btn>
            )}
          </div>
        ))
      )}
    </Drawer>
  )
}
