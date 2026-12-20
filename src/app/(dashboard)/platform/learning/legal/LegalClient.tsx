'use client'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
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
  Select,
  Td,
  Th,
  errMsg,
  exo,
  mono,
  orb,
  useToast,
} from '@/components/ui/kit'
import { AiManagerTabs } from '../AiManagerTabs'

// Page fills the window; cards flow into as many columns as fit (one on phones, two or more on wide screens).
const PAGE: React.CSSProperties = { padding: 'clamp(14px, 2.2vw, 32px)', width: '100%', boxSizing: 'border-box' }
const GRID: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 20 }
const WIDE: React.CSSProperties = { gridColumn: '1 / -1' }
const GRID_CSS = '.ai-grid > * { min-width: 0 }'

type Any = Record<string, any>
type Dash = {
  seen_at: string | null
  since: Any[]
  deadlines: Any[]
  totals: Any
  state: Any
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
  growth: Any[]
  changes: Any[]
  signals: Any[]
  questions: Any[]
  gaps: Any[]
  sources: Any[]
  runs: Any[]
  queries: Any[]
  inbox: Any[]
  glossary_count: number
  topics_count: number
}

const DOMAIN_NAMES: Record<string, string> = {
  P1: 'Customs, tariff & origin',
  P2: 'Zones (SCZone, free & investment)',
  P3: 'Trade registration & standards',
  P4: 'Transport, ports & maritime',
  P5: 'Tax affecting trade',
  P6: 'Other',
}
const STATUS_COLOR: Record<string, string> = {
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
const TIER_COLOR: Record<string, string> = { A: C.green, B: C.blue, C: C.amber, D: C.red }
const when = (t: string | null | undefined) => (t ? new Date(t).toLocaleString() : '—')
const day = (t: string | null | undefined) =>
  t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
const daysTo = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86400000)
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—')

function Stat({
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
    <div style={{ padding: '14px 16px', borderRight: `1px solid ${C.border}`, minWidth: 130, flex: '1 1 130px' }}>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{label}</div>
      <div style={{ fontFamily: orb, fontSize: 20, color, marginTop: 6 }}>{value}</div>
      {note && <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 4 }}>{note}</div>}
    </div>
  )
}
const Row = ({ children }: { children: React.ReactNode }) => (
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
const Link = ({ href, children }: { href?: string; children?: React.ReactNode }) =>
  href ? (
    <a href={href} target="_blank" rel="noreferrer noopener" style={{ color: C.blue, wordBreak: 'break-all' }}>
      {children || href}
    </a>
  ) : null

function Heatmap({ cells }: { cells: Dash['heatmap'] }) {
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

function Growth({ points }: { points: Any[] }) {
  if (points.length < 2) return <Empty>THE GROWTH LINE STARTS AFTER THE SECOND RUN</Empty>
  const W = 640,
    H = 120,
    max = Math.max(1, ...points.map(p => Number(p.registered) || 0))
  const xy = (k: string) =>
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

function Registry({
  supabase,
  flash,
  open,
}: {
  supabase: any
  flash: (m: string, ok?: boolean) => void
  open: (id: string) => void
}) {
  const [q, setQ] = useState('')
  const [year, setYear] = useState('')
  const [status, setStatus] = useState('')
  const [domain, setDomain] = useState('')
  const [res, setRes] = useState<{ total: number; rows: Any[] }>({ total: 0, rows: [] })
  const run = useCallback(async () => {
    const { data, error } = await supabase.rpc('fn_lex_search', {
      p_q: q || null,
      p_year: year ? Number(year) : null,
      p_type: null,
      p_status: status || null,
      p_domain: domain || null,
      p_limit: 100,
      p_offset: 0,
    })
    if (error) flash(errMsg(error), false)
    else setRes(data)
  }, [supabase, q, year, status, domain]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    run()
  }, [run])
  return (
    <>
      <div
        style={{
          padding: '12px 16px',
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          borderBottom: `1px solid ${C.border}`,
        }}
      >
        <Input
          placeholder="Number, id or title (AR / EN / FR)"
          value={q}
          onChange={e => setQ(e.target.value)}
          style={{ flex: '1 1 240px' }}
        />
        <Input
          placeholder="Year"
          value={year}
          onChange={e => setYear(e.target.value.replace(/\D/g, ''))}
          style={{ width: 90 }}
        />
        <Select
          value={status}
          onChange={setStatus}
          placeholder="Any status"
          style={{ width: 170 }}
          options={Object.keys(STATUS_COLOR).map(s => ({ value: s, label: s.replace(/_/g, ' ') }))}
        />
        <Select
          value={domain}
          onChange={setDomain}
          placeholder="Any domain"
          style={{ width: 220 }}
          options={Object.entries(DOMAIN_NAMES).map(([k, v]) => ({ value: k, label: `${k} · ${v}` }))}
        />
      </div>
      {res.rows.length === 0 ? (
        <Empty>NO INSTRUMENTS MATCH</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>INSTRUMENT</Th>
                <Th>TITLE</Th>
                <Th>STATUS</Th>
                <Th>DOMAIN</Th>
                <Th>DEPTH</Th>
                <Th>SOURCE</Th>
                <Th>VERIFIED</Th>
              </tr>
            </thead>
            <tbody>
              {res.rows.map(r => (
                <tr key={r.inst_id} onClick={() => open(r.inst_id)} style={{ cursor: 'pointer' }}>
                  <Td>
                    <span style={{ fontFamily: mono, fontSize: 12 }}>{r.inst_id}</span>
                  </Td>
                  <Td>
                    {r.title_ar && (
                      <div dir="rtl" lang="ar" style={{ textAlign: 'right' }}>
                        {r.title_ar}
                      </div>
                    )}
                    {r.title_en && <div>{r.title_en}</div>}
                    {!r.title_ar && !r.title_en && r.title_fr && <div lang="fr">{r.title_fr}</div>}
                  </Td>
                  <Td>
                    <Badge color={STATUS_COLOR[r.status]}>{r.status.replace(/_/g, ' ')}</Badge>
                  </Td>
                  <Td>{(r.domain_tags || []).join(' ') || 'P6'}</Td>
                  <Td>{r.depth === 2 ? r.coverage.replace('_', ' ') : 'registry'}</Td>
                  <Td>
                    <Badge color={TIER_COLOR[r.source_tier]}>TIER {r.source_tier}</Badge> {r.confidence}
                  </Td>
                  <Td>{day(r.last_verified)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ padding: '8px 16px', fontFamily: exo, fontSize: 12, color: C.faint }}>
            {res.rows.length} of {res.total} shown
          </div>
        </div>
      )}
    </>
  )
}

function Instrument({ supabase, id, onClose }: { supabase: any; id: string; onClose: () => void }) {
  const [d, setD] = useState<Any | null>(null)
  useEffect(() => {
    supabase.rpc('fn_lex_instrument', { p_inst: id }).then(({ data }: any) => setD(data))
  }, [supabase, id])
  const i = d?.current
  return (
    <Drawer open onClose={onClose} kicker="INSTRUMENT" title={id} width={680}>
      {!i ? (
        <Empty>LOADING…</Empty>
      ) : (
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 14, fontFamily: exo, fontSize: 14, color: C.text }}
        >
          {i.title_ar && (
            <div dir="rtl" lang="ar" style={{ fontSize: 17, textAlign: 'right' }}>
              {i.title_ar}
            </div>
          )}
          {i.title_en && <div>{i.title_en}</div>}
          {i.title_fr && (
            <div lang="fr" style={{ color: C.sec }}>
              {i.title_fr}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Badge color={STATUS_COLOR[i.status]}>{i.status.replace(/_/g, ' ')}</Badge>
            <Badge color={TIER_COLOR[i.source_tier]}>
              TIER {i.source_tier} · {i.confidence}
            </Badge>
            <Badge>governing text: {i.authoritative_lang}</Badge>
            {(i.domain_tags || []).map((t: string) => (
              <Badge key={t} color={C.purple}>
                {t} · {DOMAIN_NAMES[t]}
              </Badge>
            ))}
          </div>
          <div style={{ color: C.sec, fontSize: 13, lineHeight: 1.7 }}>
            Issued by {i.issuing_body || '—'} · Gazette {i.gazette_issue || '—'} of {day(i.gazette_date)} · In effect{' '}
            {day(i.effective_date)}
            {i.amends?.length > 0 && <div>Amends: {i.amends.join(', ')}</div>}
            {i.amended_by?.length > 0 && <div>Amended by: {i.amended_by.join(', ')}</div>}
            {i.repeals?.length > 0 && <div>Repeals: {i.repeals.join(', ')}</div>}
            {i.repealed_by?.length > 0 && <div>Repealed by: {i.repealed_by.join(', ')}</div>}
          </div>
          <div>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 4 }}>SOURCES</div>
            {(i.source_urls || []).map((u: string) => (
              <div key={u}>
                <Link href={u} />
              </div>
            ))}
          </div>
          <div>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 4 }}>FULL-TEXT NOTE</div>
            {d.note ? (
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: 13 }}>{d.note.body_md}</div>
            ) : (
              <span style={{ color: C.faint, fontSize: 13 }}>Registry only so far.</span>
            )}
          </div>
          {d.changes.length > 0 && (
            <div>
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 4 }}>CHANGES</div>
              {d.changes.map((c: Any) => (
                <div key={c.id} style={{ fontSize: 13, marginBottom: 6 }}>
                  {day(c.at)} · {c.kind} · {c.summary} <Link href={c.url}>source</Link>
                </div>
              ))}
            </div>
          )}
          <div style={{ fontSize: 12, color: C.faint }}>
            {d.history.length} registry line{d.history.length === 1 ? '' : 's'} · first seen {day(i.first_seen)} · last
            verified {when(i.last_verified)}
          </div>
        </div>
      )}
    </Drawer>
  )
}

function Inbox({
  supabase,
  flash,
  onDone,
}: {
  supabase: any
  flash: (m: string, ok?: boolean) => void
  onDone: () => void
}) {
  const [kind, setKind] = useState('signal')
  const [t, setT] = useState('')
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    let path: string | null = null
    if (file) {
      path = `${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`
      const { error } = await supabase.storage.from('legal-inbox').upload(path, file)
      if (error) {
        setBusy(false)
        return flash(errMsg(error), false)
      }
    }
    const { error } = await supabase.rpc('fn_lex_inbox_add', {
      p_kind: file && kind === 'signal' ? 'document' : kind,
      p_title: t,
      p_content: text,
      p_url: url,
      p_file_path: path,
      p_file_name: file?.name || null,
      p_tier: null,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Added — the next run reads it first')
    setT('')
    setText('')
    setUrl('')
    setFile(null)
    onDone()
  }
  return (
    <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
        Paste a WhatsApp or group message, a link, or attach a decree, circular or a whole export. Group messages are
        treated as unverified signals until an official source confirms them.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Select
          value={kind}
          onChange={setKind}
          style={{ width: 200 }}
          options={[
            { value: 'signal', label: 'Message or news' },
            { value: 'document', label: 'Official document' },
            { value: 'bulk', label: 'Bulk export (many laws)' },
          ]}
        />
        <Input
          placeholder="Short title (optional)"
          value={t}
          onChange={e => setT(e.target.value)}
          style={{ flex: '1 1 220px' }}
        />
      </div>
      <textarea
        value={text}
        onChange={e => setText(e.target.value)}
        rows={4}
        placeholder="Paste text here (any language)"
        dir="auto"
        style={{
          fontFamily: exo,
          fontSize: 14,
          padding: 10,
          borderRadius: 8,
          border: `1px solid ${C.border}`,
          background: C.bg,
          color: C.text,
        }}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Input
          placeholder="https://… (optional)"
          value={url}
          onChange={e => setUrl(e.target.value)}
          style={{ flex: '1 1 260px' }}
        />
        <input
          type="file"
          onChange={e => setFile(e.target.files?.[0] || null)}
          style={{ fontFamily: exo, fontSize: 13, color: C.sec }}
        />
        <Btn onClick={send} disabled={busy || (!text && !url && !file)}>
          {busy ? 'ADDING…' : 'ADD TO INBOX'}
        </Btn>
      </div>
    </div>
  )
}

function GiveLinks({
  supabase,
  flash,
  items,
  onDone,
}: {
  supabase: any
  flash: (m: string, ok?: boolean) => void
  items: Any[]
  onDone: () => void
}) {
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const urls = text
    .split(/[\s,]+/)
    .map(s => s.trim())
    .filter(Boolean)
  const send = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_lex_links_add', { p_urls: urls, p_note: note })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(data ? `${data} link${data === 1 ? '' : 's'} sent — read on the next run` : 'Already waiting to be read')
    setText('')
    setNote('')
    onDone()
  }
  const recent = items.filter(x => x.url).slice(0, 6)
  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${C.purple}`,
        borderRadius: 10,
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ fontFamily: orb, fontSize: 15, color: C.text }}>Give the engine a link to read</div>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
        Paste one or more links: a decree, a gazette page, a ministry or SCZone announcement, an article, or an index
        page of laws. The engine opens each one, judges the source itself, registers every law it can prove, and notes
        deadlines. Pages behind a login or paywall are skipped and marked.
      </div>
      <textarea
        value={text}
        onChange={e => setText(e.target.value)}
        rows={3}
        placeholder={'https://…\nhttps://…'}
        dir="ltr"
        aria-label="Links for the engine to read, one per line"
        style={{
          fontFamily: exo,
          fontSize: 14,
          padding: 10,
          borderRadius: 8,
          border: `1px solid ${C.border}`,
          background: C.bg,
          color: C.text,
        }}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Input
          placeholder="What to look for (optional), e.g. new release rules for SCZone"
          value={note}
          onChange={e => setNote(e.target.value)}
          style={{ flex: '1 1 320px' }}
        />
        <Btn onClick={send} disabled={busy || urls.length === 0}>
          {busy ? 'SENDING…' : urls.length > 1 ? `SEND ${urls.length} LINKS` : 'SEND LINK'}
        </Btn>
      </div>
      {recent.length > 0 && (
        <div
          style={{
            borderTop: `1px solid ${C.border}`,
            paddingTop: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {recent.map(x => (
            <div
              key={x.id}
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                flexWrap: 'wrap',
                fontFamily: exo,
                fontSize: 13,
                color: C.sec,
              }}
            >
              <Badge color={x.status === 'done' ? C.green : x.status === 'failed' ? C.red : C.amber}>
                {x.status === 'pending' ? 'WAITING' : x.status === 'done' ? 'READ' : 'NOT READ'}
              </Badge>
              <Link href={x.url}>{x.url.length > 70 ? x.url.slice(0, 70) + '…' : x.url}</Link>
              {x.result && <span style={{ color: C.text }}>{x.result}</span>}
              <span style={{ marginLeft: 'auto', color: C.faint }}>{day(x.uploaded_at)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const LANGS = [
  { value: 'ar', label: 'Arabic' },
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'French' },
]
const TIERS = [
  { value: 'A', label: 'A · official (gazette, ministry, authority, treaty body)' },
  { value: 'B', label: 'B · professional body, law firm, international organisation' },
  { value: 'C', label: 'C · press' },
  { value: 'D', label: 'D · social media, groups (signals only)' },
]
const KINDS = [
  { value: 'monitor', label: 'Watch for news and changes' },
  { value: 'corpus', label: 'Archive of laws (backfill)' },
  { value: 'treaty', label: 'Treaties and conventions' },
  { value: 'licence_gated', label: 'Needs subscription (public index only)' },
]
const CADENCES = [
  { value: 'hourly', label: 'Every hour' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
]

function SourceDrawer({
  supabase,
  flash,
  src,
  onClose,
  onSaved,
}: {
  supabase: any
  flash: (m: string, ok?: boolean) => void
  src: Any | null
  onClose: () => void
  onSaved: () => void
}) {
  const [f, setF] = useState<Any>(() =>
    src
      ? { ...src, lang: src.lang || [] }
      : { name: '', url: '', tier: 'A', kind: 'monitor', lang: ['ar'], cadence: 'weekly', active: true, notes: '' },
  )
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: any) => setF((x: Any) => ({ ...x, [k]: v }))
  const toggleLang = (l: string) =>
    set('lang', f.lang.includes(l) ? f.lang.filter((x: string) => x !== l) : [...f.lang, l])
  const save = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('fn_lex_source_save', {
      p_id: src?.id ?? null,
      p_name: f.name,
      p_url: f.url,
      p_tier: f.tier,
      p_kind: f.kind,
      p_langs: f.lang,
      p_cadence: f.cadence,
      p_active: f.active,
      p_notes: f.notes || null,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(src ? 'Source saved' : 'Source added — checked on the next run')
    onSaved()
    onClose()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="WATCHED SOURCE"
      title={src ? src.name : 'Add a source to watch'}
      width={520}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Btn variant="ghost" onClick={onClose}>
            CANCEL
          </Btn>
          <Btn onClick={save} disabled={busy || !f.name.trim() || !f.url.trim()}>
            {busy ? 'SAVING…' : src ? 'SAVE SOURCE' : 'ADD SOURCE'}
          </Btn>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field label="Name" required>
          <Input
            value={f.name}
            onChange={e => set('name', e.target.value)}
            placeholder="e.g. Alexandria Port Authority"
          />
        </Field>
        <Field label="Link" required>
          <Input value={f.url} onChange={e => set('url', e.target.value)} placeholder="https://…" dir="ltr" />
        </Field>
        <Field label="How reliable is it?">
          <Select value={f.tier} onChange={v => set('tier', v)} options={TIERS} />
        </Field>
        <Field label="What is it for?">
          <Select value={f.kind} onChange={v => set('kind', v)} options={KINDS} />
        </Field>
        <Field label="How often to check">
          <Select value={f.cadence} onChange={v => set('cadence', v)} options={CADENCES} />
        </Field>
        <Field label="Languages on the site">
          <div style={{ display: 'flex', gap: 14, fontFamily: exo, fontSize: 14, color: C.text }}>
            {LANGS.map(l => (
              <label key={l.value} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={f.lang.includes(l.value)} onChange={() => toggleLang(l.value)} />
                {l.label}
              </label>
            ))}
          </div>
        </Field>
        <Field label="What to look for there (optional)">
          <Input
            value={f.notes || ''}
            onChange={e => set('notes', e.target.value)}
            placeholder="e.g. circulars on release of goods"
          />
        </Field>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: exo, fontSize: 14, color: C.text }}>
          <input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)} /> Watch this source
        </label>
        {f.tier === 'D' && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
            Tier D content is kept only as unconfirmed signals until an official source confirms it.
          </div>
        )}
      </div>
    </Drawer>
  )
}

function SourcesEditor({
  supabase,
  flash,
  sources,
  onChanged,
}: {
  supabase: any
  flash: (m: string, ok?: boolean) => void
  sources: Any[]
  onChanged: () => void
}) {
  const [edit, setEdit] = useState<Any | null | undefined>(undefined)
  const toggle = async (s: Any) => {
    const { error } = await supabase.rpc('fn_lex_source_save', {
      p_id: s.id,
      p_name: s.name,
      p_url: s.url,
      p_tier: s.tier,
      p_kind: s.kind,
      p_langs: s.lang,
      p_cadence: s.cadence,
      p_active: !s.active,
      p_notes: s.notes,
    })
    if (error) flash(errMsg(error), false)
    else {
      flash(s.active ? 'Stopped watching' : 'Watching again')
      onChanged()
    }
  }
  return (
    <>
      <div
        style={{
          padding: '10px 16px',
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          Sites the engine checks on every run. Sources added here are always checked and never changed by the engine.
        </span>
        <Btn small onClick={() => setEdit(null)}>
          + ADD SOURCE
        </Btn>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <Th>SOURCE</Th>
              <Th>TIER</Th>
              <Th>CHECKED</Th>
              <Th>LANGUAGES</Th>
              <Th>LAST CHECK</Th>
              <Th>HEALTH</Th>
              <Th></Th>
            </tr>
          </thead>
          <tbody>
            {sources.map(s => (
              <tr key={s.id} style={{ opacity: s.active ? 1 : 0.5 }}>
                <Td>
                  <Link href={s.url}>{s.name}</Link>
                  {s.owner_added && (
                    <span style={{ marginLeft: 6 }}>
                      <Badge color={C.purple}>ADDED BY SUPER ADMIN</Badge>
                    </span>
                  )}
                  {s.notes && <div style={{ fontSize: 11, color: C.faint }}>{s.notes}</div>}
                </Td>
                <Td>
                  <Badge color={TIER_COLOR[s.tier]}>{s.tier}</Badge>
                </Td>
                <Td>{s.cadence}</Td>
                <Td>{(s.lang || []).join(' ')}</Td>
                <Td>{when(s.last_fetch_at)}</Td>
                <Td>
                  {!s.active ? (
                    <Badge>OFF</Badge>
                  ) : s.failures > 0 ? (
                    <Badge color={s.failures >= 3 ? C.red : C.amber}>{s.failures} FAILED</Badge>
                  ) : s.last_success_at ? (
                    <Badge color={C.green}>OK</Badge>
                  ) : (
                    <Badge>NOT YET</Badge>
                  )}
                </Td>
                <Td>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <Btn small variant="ghost" onClick={() => setEdit(s)}>
                      EDIT
                    </Btn>
                    <Btn small variant="ghost" onClick={() => toggle(s)}>
                      {s.active ? 'STOP' : 'WATCH'}
                    </Btn>
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit !== undefined && (
        <SourceDrawer
          supabase={supabase}
          flash={flash}
          src={edit}
          onClose={() => setEdit(undefined)}
          onSaved={onChanged}
        />
      )}
    </>
  )
}

function QueriesEditor({
  supabase,
  flash,
  queries,
  onChanged,
}: {
  supabase: any
  flash: (m: string, ok?: boolean) => void
  queries: Any[]
  onChanged: () => void
}) {
  const [q, setQ] = useState('')
  const [lang, setLang] = useState('ar')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [editId, setEditId] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const add = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('fn_lex_query_save', {
      p_id: null,
      p_query: q,
      p_lang: lang,
      p_retired: false,
      p_note: note || null,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Query added — searched on the next run')
    setQ('')
    setNote('')
    onChanged()
  }
  const save = async (x: Any, patch: Any) => {
    const { error } = await supabase.rpc('fn_lex_query_save', {
      p_id: x.id,
      p_query: patch.query ?? x.query,
      p_lang: x.lang,
      p_retired: patch.retired ?? x.retired,
      p_note: x.note ?? null,
    })
    if (error) flash(errMsg(error), false)
    else {
      setEditId(null)
      onChanged()
    }
  }
  const isAr = (s: string) => /[؀-ۿ]/.test(s)
  return (
    <>
      <div
        style={{
          padding: '12px 16px',
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          Words the engine searches the web with, in each language. Queries added here are always searched and never
          retired by the engine.
        </span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Select value={lang} onChange={setLang} options={LANGS} style={{ width: 120 }} />
          <Input
            value={q}
            onChange={e => setQ(e.target.value)}
            dir={isAr(q) || lang === 'ar' ? 'rtl' : 'ltr'}
            placeholder={
              lang === 'ar'
                ? 'مثال: قرار وزير المالية بشأن الإفراج المسبق'
                : lang === 'fr'
                  ? 'ex. Égypte dédouanement anticipé décret'
                  : 'e.g. Egypt pre-arrival clearance decree'
            }
            onKeyDown={e => {
              if (e.key === 'Enter' && q.trim()) add()
            }}
            style={{ flex: '2 1 280px' }}
          />
          <Input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Why (optional)"
            style={{ flex: '1 1 180px' }}
          />
          <Btn onClick={add} disabled={busy || !q.trim()}>
            + ADD QUERY
          </Btn>
        </div>
      </div>
      {queries.map(x => (
        <Row key={x.id}>
          <Badge>{x.lang.toUpperCase()}</Badge>
          {editId === x.id ? (
            <span style={{ display: 'flex', gap: 6, flex: '1 1 300px' }}>
              <Input
                value={editText}
                onChange={e => setEditText(e.target.value)}
                dir="auto"
                style={{ flex: 1 }}
                onKeyDown={e => {
                  if (e.key === 'Enter') save(x, { query: editText })
                }}
              />
              <Btn small onClick={() => save(x, { query: editText })}>
                SAVE
              </Btn>
              <Btn small variant="ghost" onClick={() => setEditId(null)}>
                CANCEL
              </Btn>
            </span>
          ) : (
            <span
              dir="auto"
              style={{
                color: x.retired ? C.faint : C.text,
                flex: '1 1 300px',
                textDecoration: x.retired ? 'line-through' : undefined,
              }}
            >
              {x.query}
              {x.note && <span style={{ color: C.faint }}> · {x.note}</span>}
            </span>
          )}
          {x.owner_added && <Badge color={C.purple}>ADDED BY SUPER ADMIN</Badge>}
          <span>
            {x.hits} hits / {x.tries} tries
          </span>
          {editId !== x.id && (
            <Btn
              small
              variant="ghost"
              onClick={() => {
                setEditId(x.id)
                setEditText(x.query)
              }}
            >
              EDIT
            </Btn>
          )}
          <Btn small variant="ghost" onClick={() => save(x, { retired: !x.retired })}>
            {x.retired ? 'USE AGAIN' : 'STOP'}
          </Btn>
        </Row>
      ))}
    </>
  )
}

function EngineCard({
  supabase,
  flash,
  onRunEnded,
}: {
  supabase: any
  flash: (m: string, ok?: boolean) => void
  onRunEnded: () => void
}) {
  const [live, setLive] = useState<Any | null>(null)
  const [busy, setBusy] = useState(false)
  const prev = useRef<string | null>(null)
  const poll = useCallback(async () => {
    const { data, error } = await supabase.rpc('fn_lex_live')
    if (error) return
    setLive(data)
    if (prev.current === 'running' && data.state !== 'running') onRunEnded()
    prev.current = data.state
  }, [supabase]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    poll()
    const ms = live?.state === 'running' || live?.state === 'queued' ? 5000 : 30000
    const t = setInterval(poll, ms)
    return () => clearInterval(t)
  }, [poll, live?.state])
  const act = async (fn: string, ok: string) => {
    setBusy(true)
    const { data, error } = await supabase.rpc(fn)
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    setLive(data)
    flash(ok)
  }
  if (!live) return null
  const r = live.run || {}
  const state = live.state as 'running' | 'queued' | 'idle'
  const color = state === 'running' ? C.green : state === 'queued' ? C.amber : C.faint
  const time = (t: string | null) =>
    t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'
  const ago = (t: string) => {
    const m = Math.round((Date.now() - new Date(t).getTime()) / 60000)
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`
  }
  const next = live.next_check_at ? new Date(live.next_check_at) : null
  const nextText = next ? next.toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${state === 'running' ? C.green : C.border}`,
        borderRadius: 10,
        overflow: 'hidden',
      }}
    >
      <style
        dangerouslySetInnerHTML={{
          __html:
            '@keyframes lexpulse{0%,100%{opacity:1}50%{opacity:.25}}@media (prefers-reduced-motion: reduce){.lex-dot{animation:none!important}}',
        }}
      />
      <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <span
          className="lex-dot"
          aria-hidden
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: color,
            animation: state === 'running' ? 'lexpulse 1.4s ease-in-out infinite' : undefined,
          }}
        />
        <div style={{ flex: '1 1 320px' }}>
          <div style={{ fontFamily: orb, fontSize: 15, color: C.text }}>
            {state === 'running' ? 'The engine is working' : state === 'queued' ? 'Run queued' : 'The engine is idle'}
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 3 }}>
            {state === 'running' && (
              <>
                Started {time(r.started_at)} · {r.mode} · {r.items_added} registered · {r.searches} searches ·{' '}
                {r.sources_polled} sources · {r.depth2_added} full-text notes
              </>
            )}
            {state === 'queued' && (
              <>
                Queued {ago(live.requested_at)}. It starts at the next scheduled check: <b>{nextText}</b>.
              </>
            )}
            {state === 'idle' && (
              <>
                {r.finished_at ? (
                  <>
                    Last run finished {ago(r.finished_at)} ({r.outcome || 'ok'}).{' '}
                  </>
                ) : (
                  'No runs yet. '
                )}
                Next scheduled run: <b>{nextText}</b>.
              </>
            )}
          </div>
        </div>
        {state === 'queued' ? (
          <Btn variant="ghost" onClick={() => act('fn_lex_cancel_request', 'Run cancelled')} disabled={busy}>
            CANCEL
          </Btn>
        ) : (
          <Btn onClick={() => act('fn_lex_request_run', 'Run queued')} disabled={busy || state === 'running'}>
            {state === 'running' ? 'RUNNING…' : 'RUN NOW'}
          </Btn>
        )}
      </div>
      {live.activity.length > 0 && (
        <div
          role="log"
          aria-live="polite"
          aria-label="What the engine is doing"
          style={{ borderTop: `1px solid ${C.border}`, maxHeight: 260, overflowY: 'auto', padding: '6px 0' }}
        >
          {live.activity.map((a: Any, i: number) => (
            <div
              key={a.id}
              style={{
                display: 'flex',
                gap: 12,
                padding: '5px 16px',
                fontFamily: exo,
                fontSize: 13,
                color: i === 0 && state === 'running' ? C.text : C.sec,
                alignItems: 'baseline',
              }}
            >
              <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, width: 46, flexShrink: 0 }}>
                {time(a.at)}
              </span>
              <span
                style={{
                  width: 120,
                  flexShrink: 0,
                  color:
                    a.step === 'Registered' || a.step === 'Deadline'
                      ? C.green
                      : a.step === 'Finished'
                        ? C.purple
                        : C.text,
                }}
              >
                {a.step}
              </span>
              <span dir="auto" style={{ wordBreak: 'break-word' }}>
                {a.detail}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function LegalClient() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const [d, setD] = useState<Dash | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [glossary, setGlossary] = useState<Any[] | null>(null)
  const [ask, setAsk] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('fn_lex_dashboard')
    if (error) flash(errMsg(error), false)
    else setD(data)
  }, [supabase]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load()
  }, [load])
  const markSeen = async () => {
    await supabase.rpc('fn_lex_mark_seen')
    load()
  }
  const loadGlossary = async () => {
    const { data } = await supabase.rpc('fn_lex_glossary')
    setGlossary(data || [])
  }
  const addQuestion = async () => {
    const { error } = await supabase.rpc('fn_lex_question_add', { p_question: ask, p_would_answer: null })
    if (error) flash(errMsg(error), false)
    else {
      setAsk('')
      flash('Question queued at the top for the next run')
      load()
    }
  }

  if (!d)
    return (
      <div style={{ padding: 32 }}>
        {toast}
        <Empty>LOADING…</Empty>
      </div>
    )
  const t = d.totals || {}
  const lastRun = d.runs[0]
  const upcoming = d.deadlines.filter(x => daysTo(x.due_date) >= 0)

  return (
    <div style={PAGE}>
      <style dangerouslySetInnerHTML={{ __html: GRID_CSS }} />
      {toast}
      <PageHeader
        kicker="PLATFORM OWNER ONLY"
        title="AI LOGISTICS MANAGER"
        sub="LEGAL & REGULATORY INTELLIGENCE · EGYPT 1952 → TODAY · ARABIC · ENGLISH · FRENCH · SILENT"
        right={
          <Btn variant="ghost" onClick={load}>
            REFRESH
          </Btn>
        }
      />
      <AiManagerTabs active="legal" />

      <div className="ai-grid" style={GRID}>
        <div style={WIDE}>
          <EngineCard supabase={supabase} flash={flash} onRunEnded={load} />
        </div>
        <GiveLinks supabase={supabase} flash={flash} items={d.inbox} onDone={load} />
        {upcoming.length > 0 && (
          <Panel id="lex-deadlines" title={`DEADLINES · ${upcoming.length}`}>
            {upcoming.map(x => {
              const n = daysTo(x.due_date)
              return (
                <Row key={x.id}>
                  <Badge color={n <= 7 ? C.red : n <= 30 ? C.amber : C.blue}>{n === 0 ? 'TODAY' : `${n} DAYS`}</Badge>
                  <span style={{ color: C.text, flex: '1 1 300px' }}>{x.what}</span>
                  <span>{day(x.due_date)}</span>
                  {x.inst_id && (
                    <a
                      onClick={() => setOpenId(x.inst_id)}
                      style={{ cursor: 'pointer', color: C.blue, fontFamily: mono, fontSize: 12 }}
                    >
                      {x.inst_id}
                    </a>
                  )}
                  <Link href={x.source_url}>source</Link>
                </Row>
              )
            })}
          </Panel>
        )}

        <Panel
          id="lex-since"
          title={`WHAT CHANGED SINCE ${d.seen_at ? day(d.seen_at).toUpperCase() : 'THE START'} · ${d.since.length}`}
          right={
            d.since.length > 0 ? (
              <Btn small variant="ghost" onClick={markSeen}>
                MARK AS SEEN
              </Btn>
            ) : undefined
          }
        >
          {d.since.length === 0 ? (
            <Empty>NOTHING NEW</Empty>
          ) : (
            d.since.map(c => (
              <Row key={c.id}>
                <Badge color={TIER_COLOR[c.tier] || C.faint}>TIER {c.tier || '?'}</Badge>
                <Badge>{c.kind}</Badge>
                <span style={{ color: C.text, flex: '1 1 300px' }}>{c.summary}</span>
                {c.inst_id && (
                  <a
                    onClick={() => setOpenId(c.inst_id)}
                    style={{ cursor: 'pointer', color: C.blue, fontFamily: mono, fontSize: 12 }}
                  >
                    {c.inst_id}
                  </a>
                )}
                <span>{day(c.at)}</span>
                <Link href={c.url}>source</Link>
              </Row>
            ))
          )}
        </Panel>

        <Panel id="lex-totals" style={WIDE} title="KNOWLEDGE BASE">
          <div style={{ display: 'flex', flexWrap: 'wrap' }}>
            <Stat
              label="REGISTERED"
              value={t.registered ?? 0}
              note="every instrument found (depth 1)"
              color={C.purple}
            />
            <Stat label="FULL-TEXT NOTES" value={t.depth2 ?? 0} note="counted separately (depth 2)" color={C.green} />
            <Stat label="TOPICS" value={t.topics ?? 0} />
            <Stat label="GLOSSARY" value={t.glossary ?? 0} note="AR · EN · FR" />
            <Stat
              label="OPEN SIGNALS"
              value={t.signals_open ?? 0}
              note={`${t.signals_resolved ?? 0} resolved`}
              color={C.amber}
            />
            <Stat
              label="RUNS"
              value={t.runs ?? 0}
              note={lastRun ? `last ${when(lastRun.started_at)}` : 'not run yet'}
            />
          </div>
          {lastRun?.summary && (
            <div
              style={{
                padding: '12px 16px',
                borderTop: `1px solid ${C.border}`,
                fontFamily: exo,
                fontSize: 13,
                color: C.sec,
                whiteSpace: 'pre-wrap',
              }}
            >
              {lastRun.summary}
            </div>
          )}
        </Panel>

        <Panel id="lex-phases" style={WIDE} title="BACKFILL COVERAGE BY PERIOD">
          <div style={{ padding: '10px 16px', fontFamily: exo, fontSize: 13, color: C.faint }}>
            Now working on phase {d.state?.backfill?.phase ?? 1}
            {d.state?.backfill?.year ? ` · ${d.state.backfill.year}` : ''}
            {d.state?.backfill?.type ? ` · ${d.state.backfill.type}` : ''}. A percentage appears only when the expected
            total has a stated basis.
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>PHASE</Th>
                <Th>PERIOD</Th>
                <Th>REGISTERED</Th>
                <Th>EXPECTED</Th>
                <Th>REGISTRY COVERAGE</Th>
                <Th>FULL TEXT</Th>
              </tr>
            </thead>
            <tbody>
              {d.phases.map(p => (
                <tr key={p.phase}>
                  <Td>{p.phase}</Td>
                  <Td>{p.label}</Td>
                  <Td>{p.registered}</Td>
                  <Td>
                    {p.estimate?.total ? (
                      <span title={p.estimate.basis}>
                        {p.estimate.total}{' '}
                        <span style={{ color: C.faint, fontSize: 12 }}>({p.estimate.basis || 'no basis'})</span>
                      </span>
                    ) : (
                      <span style={{ color: C.faint }}>unknown</span>
                    )}
                  </Td>
                  <Td>{p.estimate?.total && p.estimate?.basis ? pct(p.registered, p.estimate.total) : '—'}</Td>
                  <Td>
                    {p.full_text}{' '}
                    <span style={{ color: C.faint, fontSize: 12 }}>
                      ({pct(p.full_text, p.registered)} of registered)
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel id="lex-domains" title="FULL-TEXT COVERAGE BY DOMAIN">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>DOMAIN</Th>
                <Th>REGISTERED</Th>
                <Th>IN FORCE</Th>
                <Th>IN FORCE WITH FULL TEXT</Th>
                <Th>ALL WITH FULL TEXT</Th>
              </tr>
            </thead>
            <tbody>
              {d.domains.map(x => (
                <tr key={x.domain}>
                  <Td>
                    <b>{x.domain}</b> · {DOMAIN_NAMES[x.domain]}
                  </Td>
                  <Td>{x.registered}</Td>
                  <Td>{x.in_force}</Td>
                  <Td>
                    {x.in_force_full_text}{' '}
                    <span style={{ color: C.faint, fontSize: 12 }}>({pct(x.in_force_full_text, x.in_force)})</span>
                  </Td>
                  <Td>{x.full_text}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel id="lex-growth" title="GROWTH">
          <Growth points={d.growth} />
        </Panel>
        <Panel id="lex-heat" style={WIDE} title="INSTRUMENTS BY YEAR AND TYPE · 1952 → TODAY">
          <Heatmap cells={d.heatmap} />
        </Panel>

        <Panel id="lex-registry" style={WIDE} title="REGISTRY">
          <Registry supabase={supabase} flash={flash} open={setOpenId} />
        </Panel>

        <Panel id="lex-changes" title="LAST 20 CHANGES">
          {d.changes.length === 0 ? (
            <Empty>NO CHANGES RECORDED YET</Empty>
          ) : (
            d.changes.map(c => (
              <Row key={c.id}>
                <span style={{ width: 110 }}>{day(c.at)}</span>
                <Badge color={TIER_COLOR[c.tier] || C.faint}>TIER {c.tier || '?'}</Badge>
                <Badge>{c.kind}</Badge>
                <span style={{ color: C.text, flex: '1 1 300px' }}>{c.summary}</span>
                <Link href={c.url}>source</Link>
              </Row>
            ))
          )}
        </Panel>

        <Panel id="lex-signals" title={`UNCONFIRMED SIGNALS · ${d.signals.length}`}>
          {d.signals.length === 0 ? (
            <Empty>NO OPEN SIGNALS</Empty>
          ) : (
            d.signals.map(s => (
              <Row key={s.id}>
                <Badge color={TIER_COLOR[s.tier]}>TIER {s.tier}</Badge>
                <span dir="auto" style={{ color: C.text, flex: '1 1 300px' }}>
                  {s.claim}
                </span>
                {s.would_confirm && <span style={{ color: C.faint }}>confirm via: {s.would_confirm}</span>}
                <span>{day(s.created_at)}</span>
                <Link href={s.source_url}>source</Link>
              </Row>
            ))
          )}
        </Panel>

        <Panel id="lex-questions" title="OPEN QUESTIONS">
          <div style={{ padding: '10px 16px', display: 'flex', gap: 8, borderBottom: `1px solid ${C.border}` }}>
            <Input
              placeholder="Ask the researcher something to find out (goes to the top of the list)"
              value={ask}
              onChange={e => setAsk(e.target.value)}
              style={{ flex: 1 }}
            />
            <Btn onClick={addQuestion} disabled={!ask.trim()}>
              ADD
            </Btn>
          </div>
          {d.questions.length === 0 ? (
            <Empty>NO OPEN QUESTIONS</Empty>
          ) : (
            d.questions.map(q => (
              <Row key={q.id}>
                <Badge>#{q.rank}</Badge>
                <span dir="auto" style={{ color: C.text, flex: '1 1 300px' }}>
                  {q.question}
                </span>
                {q.would_answer && <span style={{ color: C.faint }}>{q.would_answer}</span>}
              </Row>
            ))
          )}
        </Panel>

        <Panel id="lex-gaps" title={`NUMBERING GAPS · ${d.gaps.length}`}>
          {d.gaps.length === 0 ? (
            <Empty>NO UNEXPLAINED GAPS</Empty>
          ) : (
            d.gaps.map(g => (
              <Row key={g.id}>
                <span style={{ width: 60 }}>{g.year}</span>
                <Badge>{g.type}</Badge>
                <span style={{ fontFamily: mono }}>{g.numbers}</span>
              </Row>
            ))
          )}
        </Panel>

        <Panel id="lex-inbox" title="LEGAL INBOX">
          <Inbox supabase={supabase} flash={flash} onDone={load} />
          {d.inbox.map(x => (
            <Row key={x.id}>
              <Badge color={x.status === 'done' ? C.green : x.status === 'failed' ? C.red : C.amber}>{x.status}</Badge>
              <Badge>{x.kind}</Badge>
              <span dir="auto" style={{ color: C.text, flex: '1 1 260px' }}>
                {x.title || x.file_name || (x.content || x.url || '').slice(0, 90)}
              </span>
              {x.result && <span style={{ color: C.faint }}>{x.result}</span>}
              <span>{day(x.uploaded_at)}</span>
            </Row>
          ))}
        </Panel>

        <Panel
          id="lex-glossary"
          style={WIDE}
          title={`GLOSSARY · ${d.glossary_count}`}
          right={
            <Btn small variant="ghost" onClick={loadGlossary}>
              SHOW
            </Btn>
          }
        >
          {glossary === null ? (
            <Empty>PRESS SHOW TO LOAD THE TERMS</Empty>
          ) : glossary.length === 0 ? (
            <Empty>NO TERMS YET</Empty>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>ENGLISH</Th>
                  <Th>العربية</Th>
                  <Th>FRANÇAIS</Th>
                  <Th>MEANING</Th>
                </tr>
              </thead>
              <tbody>
                {glossary.map(g => (
                  <tr key={g.id}>
                    <Td>{g.term_en}</Td>
                    <Td>
                      <span dir="rtl" lang="ar">
                        {g.term_ar}
                      </span>
                    </Td>
                    <Td>
                      <span lang="fr">{g.term_fr}</span>
                    </Td>
                    <Td>{g.definition}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel id="lex-sources" style={WIDE} title={`WATCHED SOURCES · ${d.sources.filter(x => x.active).length} ON`}>
          <SourcesEditor supabase={supabase} flash={flash} sources={d.sources} onChanged={load} />
        </Panel>

        <Panel
          id="lex-queries"
          style={WIDE}
          title={`SEARCH QUERIES · ${d.queries.filter(q => !q.retired).length} ACTIVE`}
        >
          <QueriesEditor supabase={supabase} flash={flash} queries={d.queries} onChanged={load} />
        </Panel>

        <Panel id="lex-runs" style={WIDE} title="RUN LOG">
          {d.runs.length === 0 ? (
            <Empty>NO RUNS YET · THE DAILY RESEARCH RUN STARTS WITH A BOOTSTRAP</Empty>
          ) : (
            d.runs.map(r => (
              <Row key={r.id}>
                <span style={{ width: 150 }}>{when(r.started_at)}</span>
                <Badge color={r.mode === 'bootstrap' ? C.purple : C.blue}>{r.mode}</Badge>
                <span>
                  +{r.items_added} registered · +{r.depth2_added} full text · {r.searches} searches · {r.sources_polled}{' '}
                  sources · {r.signals_resolved} signals
                </span>
                {!r.finished_at && <Badge color={C.amber}>RUNNING OR STOPPED</Badge>}
                {r.summary && (
                  <div style={{ flexBasis: '100%', whiteSpace: 'pre-wrap', color: C.faint }}>{r.summary}</div>
                )}
              </Row>
            ))
          )}
        </Panel>
      </div>
      {openId && <Instrument supabase={supabase} id={openId} onClose={() => setOpenId(null)} />}
    </div>
  )
}
