'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { trAuditList12, trAuditSave12 } from '../data/admin'
import { Badge, Btn, C, Empty, PageHeader, Panel, Td, Th, errMsg, exo, mono, useToast } from '@/shared/ui/kit'
import { loadAllBuiltinRows } from '@/infra/i18n/dict'

const LANGS = [
  { k: 'ar', label: 'ARABIC', rtl: true },
  { k: 'tr', label: 'TURKISH', rtl: false },
  { k: 'fr', label: 'FRENCH', rtl: false },
  { k: 'es', label: 'SPANISH', rtl: false },
  { k: 'zh_cn', label: 'CHINESE', rtl: false },
  { k: 'de', label: 'GERMAN', rtl: false },
  { k: 'hi', label: 'HINDI', rtl: false },
  { k: 'pt', label: 'PORTUGUESE', rtl: false },
  { k: 'ja', label: 'JAPANESE', rtl: false },
  { k: 'ru', label: 'RUSSIAN', rtl: false },
  { k: 'ko', label: 'KOREAN', rtl: false },
] as const
// The built-in dictionary of the app holds the first five languages; the others come from the database (AI, then reviewed here)
const BUILT = ['ar', 'tr', 'fr', 'es', 'zh_cn'] as const
const blank = () => Object.fromEntries(LANGS.map(l => [l.k, ''])) as Record<LangKey, string>
const vals = (r: TrRow) => Object.fromEntries(LANGS.map(l => [l.k, r[l.k] || ''])) as Record<LangKey, string>
type LangKey = (typeof LANGS)[number]['k']
/** One text with its translations, as public.fn_tr_audit_list_12 returns it, merged with the built-in dictionary. */
type TrRow = {
  en: string
  kind: string
  virtual?: boolean
  reviewed?: boolean | null
  reviewed_at?: string | null
  edited_at?: string | null
  updated_at?: string | null
  by_name?: string | null
  last_error?: string | null
  builtin?: (string | undefined)[] | null
} & { [K in LangKey]?: string | null }
const PAGE = 100
const KIND_LABEL: Record<string, string> = { name: 'NAME', ui: 'SCREEN · AI', dict: 'SCREEN · BUILT IN' }
const KIND_COLOR = (k: string) => (k === 'name' ? C.blue : k === 'ui' ? C.amber : C.faint)
const ctl = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
} as const
const cell = { ...ctl, width: '100%', minWidth: 140, padding: '4px 6px', fontSize: 13 } as const

export default function TranslationsClient() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const flashRef = useRef(flash)
  flashRef.current = flash
  const [q, setQ] = useState('')
  const [qq, setQq] = useState('')
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const [all, setAll] = useState<TrRow[]>([])
  const [loading, setLoading] = useState(true)
  const [edit, setEdit] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<LangKey, string>>(blank)
  const [busy, setBusy] = useState('')

  useEffect(() => {
    const t = setTimeout(() => {
      setQq(q.trim().toLowerCase())
      setPage(0)
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  // Database rows (names, AI texts, corrected built-in texts) merged with the built-in dictionary of the app.
  const load = useCallback(async () => {
    setLoading(true)
    const db: TrRow[] = []
    for (let off = 0; off < 50000; off += 500) {
      const { data, error } = await trAuditList12(supabase, { p_limit: 500, p_offset: off })
      if (error) {
        flashRef.current(errMsg(error), false)
        break
      }
      const d = (data || {}) as { rows?: TrRow[] }
      db.push(...(d.rows || []))
      if (!d.rows || d.rows.length < 500) break
    }
    let auto: Record<string, (string | undefined)[]> = {}
    try {
      auto = await loadAllBuiltinRows()
    } catch {}
    const seen = new Map<string, TrRow>()
    for (const r of db) {
      const b = auto[r.en] || null
      const x: TrRow = { ...r, builtin: b }
      if (b)
        BUILT.forEach((k, i) => {
          if (!x[k]) x[k] = b[i] || null
        })
      seen.set(r.en, x)
    }
    for (const [en, v] of Object.entries(auto)) {
      if (seen.has(en)) continue
      seen.set(en, {
        en,
        ar: v[0] || null,
        tr: v[1] || null,
        fr: v[2] || null,
        es: v[3] || null,
        zh_cn: v[4] || null,
        kind: 'dict',
        reviewed: false,
        builtin: v,
        virtual: true,
      })
    }
    const order = (k: string) => (k === 'name' ? 0 : k === 'ui' ? 1 : 2)
    setAll(
      Array.from(seen.values()).sort(
        (a, b) => order(a.kind) - order(b.kind) || a.en.toLowerCase().localeCompare(b.en.toLowerCase()),
      ),
    )
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    load()
  }, [load])

  const missing = (r: TrRow) => LANGS.some(l => !r[l.k])
  const stats = useMemo(
    () => ({
      all: all.length,
      reviewed: all.filter(r => r.reviewed).length,
      edited: all.filter(r => r.edited_at).length,
      missing: all.filter(missing).length,
      error: all.filter(r => r.last_error).length,
    }),
    [all],
  )
  const filtered = useMemo(
    () =>
      all.filter(
        r =>
          (!kind || r.kind === kind) &&
          (!status ||
            (status === 'missing'
              ? missing(r)
              : status === 'unreviewed'
                ? !r.reviewed
                : status === 'reviewed'
                  ? !!r.reviewed
                  : status === 'edited'
                    ? !!r.edited_at
                    : status === 'error'
                      ? !!r.last_error
                      : true)) &&
          (!qq || [r.en, ...LANGS.map(l => r[l.k])].some(x => x && String(x).toLowerCase().includes(qq))),
      ),
    [all, kind, status, qq],
  )
  const total = filtered.length
  const rows = filtered.slice(page * PAGE, page * PAGE + PAGE)

  const startEdit = (r: TrRow) => {
    setEdit(r.en)
    setDraft(vals(r))
  }
  const save = async (r: TrRow, reviewed: boolean, vals?: Record<LangKey, string>) => {
    const v = vals || draft
    setBusy(r.en)
    const { error } = await trAuditSave12(supabase, { p_en: r.en, p_vals: v, p_reviewed: reviewed })
    setBusy('')
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    try {
      sessionStorage.removeItem('byk_names')
      sessionStorage.removeItem('byk_names2')
    } catch {}
    flashRef.current(vals ? (reviewed ? 'Marked as reviewed' : 'Review removed') : 'Translation saved', true)
    setEdit(null)
    load()
  }
  const toggleReviewed = (r: TrRow) => save(r, !r.reviewed, vals(r))

  const chip = (label: string, n: number, onClick: () => void, active: boolean) => (
    <button
      key={label}
      onClick={onClick}
      style={{
        background: active ? C.blue + '22' : 'transparent',
        border: `1px solid ${active ? C.blue : C.border}`,
        borderRadius: 6,
        padding: '6px 10px',
        color: active ? C.text : C.muted,
        fontFamily: mono,
        fontSize: 12,
        cursor: 'pointer',
      }}
    >
      {label} <b style={{ color: C.text }}>{n ?? '—'}</b>
    </button>
  )
  const pages = Math.max(1, Math.ceil(total / PAGE))

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {node}
      <PageHeader
        kicker="PLATFORM"
        title="TRANSLATION AUDIT"
        sub="EVERY TRANSLATION IN THE APP. CHECK, CORRECT AND MARK AS REVIEWED"
      />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {chip(
          'ALL',
          stats.all,
          () => {
            setStatus('')
            setKind('')
            setPage(0)
          },
          !status && !kind,
        )}
        {chip(
          'NOT REVIEWED',
          stats.all - stats.reviewed,
          () => {
            setStatus('unreviewed')
            setPage(0)
          },
          status === 'unreviewed',
        )}
        {chip(
          'REVIEWED',
          stats.reviewed,
          () => {
            setStatus('reviewed')
            setPage(0)
          },
          status === 'reviewed',
        )}
        {chip(
          'EDITED',
          stats.edited,
          () => {
            setStatus('edited')
            setPage(0)
          },
          status === 'edited',
        )}
        {chip(
          'MISSING A LANGUAGE',
          stats.missing,
          () => {
            setStatus('missing')
            setPage(0)
          },
          status === 'missing',
        )}
        {chip(
          'AI ERRORS',
          stats.error,
          () => {
            setStatus('error')
            setPage(0)
          },
          status === 'error',
        )}
      </div>

      <Panel>
        <div
          style={{
            padding: 12,
            borderBottom: `1px solid ${C.border}`,
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <input
            aria-label="Search translations"
            placeholder="Search in any language…"
            value={q}
            onChange={e => setQ(e.target.value)}
            style={{ ...ctl, minWidth: 260 }}
          />
          <select
            aria-label="Type"
            value={kind}
            onChange={e => {
              setKind(e.target.value)
              setPage(0)
            }}
            style={ctl}
          >
            <option value="">All types</option>
            <option value="name">Names from the database</option>
            <option value="ui">Screen texts translated by AI</option>
            <option value="dict">Built-in screen texts</option>
          </select>
          <select
            aria-label="Status"
            value={status}
            onChange={e => {
              setStatus(e.target.value)
              setPage(0)
            }}
            style={ctl}
          >
            <option value="">Any status</option>
            <option value="unreviewed">Not reviewed</option>
            <option value="reviewed">Reviewed</option>
            <option value="edited">Edited</option>
            <option value="missing">Missing a language</option>
            <option value="error">AI errors</option>
          </select>
          <span style={{ flex: 1 }} />
          <span
            style={{ fontFamily: mono, fontSize: 12, color: C.muted }}
          >{`${total} TEXTS · PAGE ${page + 1} OF ${pages}`}</span>
          <Btn variant="ghost" color={C.muted} disabled={page === 0} onClick={() => setPage(p => Math.max(0, p - 1))}>
            PREVIOUS
          </Btn>
          <Btn variant="ghost" color={C.muted} disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}>
            NEXT
          </Btn>
        </div>

        {loading && !all.length ? (
          <Empty>LOADING…</Empty>
        ) : rows.length === 0 ? (
          <Empty>NO TRANSLATIONS MATCH</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>ENGLISH</Th>
                  {LANGS.map(l => (
                    <Th key={l.k}>{l.label}</Th>
                  ))}
                  <Th>TYPE</Th>
                  <Th>STATUS</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const on = edit === r.en
                  return (
                    <tr key={r.en} style={{ verticalAlign: 'top', background: on ? C.blue + '11' : undefined }}>
                      <Td style={{ fontFamily: exo, fontSize: 13, maxWidth: 260, wordBreak: 'break-word' }}>
                        <b translate="no">{r.en}</b>
                        {r.last_error && (
                          <div translate="no" style={{ fontFamily: mono, fontSize: 11, color: C.red }}>
                            {String(r.last_error).slice(0, 120)}
                          </div>
                        )}
                      </Td>
                      {LANGS.map(l => (
                        <Td key={l.k} style={{ fontFamily: exo, fontSize: 13, maxWidth: 220, wordBreak: 'break-word' }}>
                          {on ? (
                            <textarea
                              dir={l.rtl ? 'rtl' : 'ltr'}
                              rows={2}
                              value={draft[l.k]}
                              onChange={e => setDraft(d => ({ ...d, [l.k]: e.target.value }))}
                              style={cell}
                            />
                          ) : r[l.k] ? (
                            <span translate="no" dir={l.rtl ? 'rtl' : 'ltr'}>
                              {r[l.k]}
                            </span>
                          ) : (
                            <span style={{ color: C.red, fontFamily: mono, fontSize: 11 }}>MISSING</span>
                          )}
                        </Td>
                      ))}
                      <Td>
                        <Badge color={KIND_COLOR(r.kind)}>{KIND_LABEL[r.kind] || r.kind}</Badge>
                      </Td>
                      <Td>
                        <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {r.reviewed ? (
                            <Badge color={C.green}>REVIEWED</Badge>
                          ) : (
                            <Badge color={C.faint}>NOT REVIEWED</Badge>
                          )}
                          {r.edited_at && <Badge color={C.blue}>EDITED</Badge>}
                        </span>
                        {(r.by_name || r.edited_at || r.reviewed_at) && (
                          <div translate="no" style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginTop: 4 }}>
                            {r.by_name || ''}{' '}
                            {new Date(r.edited_at || r.reviewed_at || r.updated_at || '').toLocaleDateString()}
                          </div>
                        )}
                      </Td>
                      <Td>
                        <span style={{ display: 'flex', gap: 6, flexDirection: 'column' }}>
                          {on ? (
                            <>
                              <Btn disabled={busy === r.en} onClick={() => save(r, true)}>
                                SAVE
                              </Btn>
                              <Btn variant="ghost" color={C.muted} onClick={() => setEdit(null)}>
                                CANCEL
                              </Btn>
                            </>
                          ) : (
                            <>
                              <Btn variant="ghost" color={C.blue} onClick={() => startEdit(r)}>
                                EDIT
                              </Btn>
                              <Btn
                                variant="ghost"
                                color={r.reviewed ? C.muted : C.green}
                                disabled={busy === r.en}
                                onClick={() => toggleReviewed(r)}
                              >
                                {r.reviewed ? 'UNMARK' : 'MARK REVIEWED'}
                              </Btn>
                            </>
                          )}
                        </span>
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ padding: 12, fontFamily: exo, fontSize: 12, color: C.sec, lineHeight: 1.6 }}>
          A saved correction shows in the app for every user within a minute (after a page reload). Names typed by users
          are translated by AI on save; new screen texts are translated by AI when a new version is published.
        </div>
      </Panel>
    </div>
  )
}
