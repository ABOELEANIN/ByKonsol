'use client'

import DOMPurify from 'isomorphic-dompurify'
import { useT } from '@/infra/i18n/client'
import { useState, useEffect, useRef } from 'react'
import { appDocLiveMap } from '../data/documents'
import { createClient } from '@/infra/supabase/client'
import { errMsg, exo, C, mono } from '@/shared/ui/kit'

// Doc section bodies are admin-authored HTML; sanitize before rendering so a stored
// <script>/onerror/javascript: payload cannot run in a reader's session.
export const cleanHtml = (html?: string) => DOMPurify.sanitize(html || '')

export type Aud = 'clients' | 'users' | 'admins'

export type Sec = {
  id: string
  sort_order: number
  level: number
  heading: string
  body?: string
  to_clients: boolean
  to_users: boolean
  to_admins: boolean
}

export type Doc = {
  id: string
  code: string
  group_no: number
  group_title: string
  title: string
  kind: 'text' | 'slides' | 'page' | 'live'
  sections: Sec[]
}

export type Full = Doc & { style: string | null; meta: { fonts?: string[] } }

export const AUDS: {
  key: Aud
  col: 'to_clients' | 'to_users' | 'to_admins'
  label: string
  short: string
  color: string
  who: string
}[] = [
  { key: 'admins', col: 'to_admins', label: 'PORTAL ADMINS', short: 'A', color: '#38BDF8', who: 'Portal Admins' },
  {
    key: 'clients',
    col: 'to_clients',
    label: 'PORTAL CLIENTS',
    short: 'C',
    color: '#22C55E',
    who: 'Logistics Directors and Logistics Managers',
  },
  {
    key: 'users',
    col: 'to_users',
    label: 'PORTAL USERS',
    short: 'U',
    color: '#FBBF24',
    who: 'Internal and external users',
  },
]

export type LiveCol = { name: string; type: string; null: boolean; comment: string | null }

export type LiveRel = {
  schema: string
  name: string
  type: string
  rows: number
  comment: string | null
  columns: LiveCol[]
}

/** Live map of every table and column, read from the database when opened. */
export function LiveMap() {
  const t = useT()
  const [rels, setRels] = useState<LiveRel[] | null>(null)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  useEffect(() => {
    appDocLiveMap(createClient()).then(({ data, error }: any) => {
      if (error) {
        setErr(errMsg(error))
        setRels([])
        return
      }
      setRels((data || []) as LiveRel[])
    })
  }, [])
  if (!rels) return <div style={{ padding: 24, fontFamily: exo, color: C.muted }}>{t('Loading…')}</div>
  if (err) return <div style={{ padding: 24, fontFamily: exo, color: C.red }}>{err}</div>
  const needle = q.trim().toLowerCase()
  const hit = (r: LiveRel) =>
    !needle ||
    (r.schema + '.' + r.name).toLowerCase().includes(needle) ||
    (r.comment || '').toLowerCase().includes(needle) ||
    r.columns.some(c => c.name.toLowerCase().includes(needle))
  const shownRels = rels.filter(hit)
  const schemas = Array.from(new Set(rels.map(r => r.schema)))
  const cols = rels.reduce((n, r) => n + r.columns.length, 0)
  return (
    <div>
      <div className="ig-stats">
        <div className="ig-stat">
          <b>{schemas.length}</b>
          <span>{t('cores (schemas)')}</span>
        </div>
        <div className="ig-stat">
          <b>{rels.filter(r => r.type !== 'view').length}</b>
          <span>{t('tables')}</span>
        </div>
        <div className="ig-stat">
          <b>{rels.filter(r => r.type === 'view').length}</b>
          <span>{t('views (queries)')}</span>
        </div>
        <div className="ig-stat">
          <b>{cols.toLocaleString()}</b>
          <span>{t('columns')}</span>
        </div>
      </div>
      <input
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder={t('Search tables and columns')}
        aria-label={t('Search tables and columns')}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          background: 'transparent',
          color: C.text,
          border: `1px solid ${C.border}`,
          borderRadius: 4,
          fontFamily: exo,
          fontSize: 13,
          padding: '8px 10px',
          margin: '4px 0 12px',
        }}
      />
      {schemas.map(sc => {
        const list = shownRels.filter(r => r.schema === sc)
        if (!list.length) return null
        return (
          <div key={sc} style={{ marginBottom: 16 }}>
            <div style={{ fontFamily: mono, fontSize: 13, fontWeight: 700, color: C.blue, margin: '0 0 6px' }}>
              {sc} <span style={{ color: C.faint, fontWeight: 400 }}>· {list.length}</span>
            </div>
            {list.map(r => {
              const k = r.schema + '.' + r.name
              const on = !!open[k] || (!!needle && r.columns.some(c => c.name.toLowerCase().includes(needle)))
              return (
                <div key={k} style={{ border: `1px solid ${C.border}`, borderRadius: 6, marginBottom: 6 }}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setOpen(o => ({ ...o, [k]: !o[k] }))}
                    onKeyDown={e => {
                      if (e.key === 'Enter') setOpen(o => ({ ...o, [k]: !o[k] }))
                    }}
                    style={{
                      display: 'flex',
                      gap: 10,
                      alignItems: 'baseline',
                      padding: '7px 10px',
                      cursor: 'pointer',
                      fontFamily: exo,
                      fontSize: 13,
                    }}
                  >
                    <span style={{ fontFamily: mono, color: C.text, fontWeight: 600 }}>{r.name}</span>
                    <span style={{ fontSize: 11, color: r.type === 'view' ? '#A78BFA' : C.faint }}>{t(r.type)}</span>
                    <span style={{ fontSize: 11, color: C.faint }}>
                      {r.columns.length} {t('columns')}
                      {r.type !== 'view' ? ` · ~${r.rows.toLocaleString()} ${t('rows')}` : ''}
                    </span>
                    <span
                      style={{
                        flex: 1,
                        color: C.muted,
                        fontSize: 12,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {r.comment || ''}
                    </span>
                    <span style={{ color: C.faint }}>{on ? '▾' : '▸'}</span>
                  </div>
                  {on && (
                    <div className="byk-doc" style={{ padding: '0 10px 8px' }}>
                      <table>
                        <thead>
                          <tr>
                            <th>{t('Column')}</th>
                            <th>{t('Type')}</th>
                            <th>{t('Required')}</th>
                            <th>{t('Description')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.columns.map(c => (
                            <tr key={c.name}>
                              <td>
                                <code>{c.name}</code>
                              </td>
                              <td>
                                <code>{c.type}</code>
                              </td>
                              <td>{c.null ? '' : '✓'}</td>
                              <td>{c.comment || ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

/** Tick box that also shows "some ticked". */
export function Tick({
  on,
  some,
  color,
  title,
  onChange,
  disabled,
}: {
  on: boolean
  some?: boolean
  color: string
  title: string
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  const r = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (r.current) r.current.indeterminate = !!some && !on
  }, [some, on])
  return (
    <input
      ref={r}
      type="checkbox"
      checked={on}
      disabled={disabled}
      title={title}
      aria-label={title}
      onChange={e => onChange(e.target.checked)}
      onClick={e => e.stopPropagation()}
      style={{ width: 16, height: 16, accentColor: color, cursor: disabled ? 'default' : 'pointer', margin: 0 }}
    />
  )
}

/** One slide, drawn at 1920 x 1080 and scaled to the width it has. */
// house theme laid over imported decks, so every deck matches the other documents' slides
export const HOUSE =
  `:root{--bg:#04101A;--bg2:#0B2233;--panel:rgba(56,189,248,0.07);--line:rgba(148,163,184,0.35);--ink:#FFFFFF;--body:#E8F1F7;--teal:#38BDF8;--sky:#38BDF8}
` +
  `section,section.alt{background:linear-gradient(160deg,#0B2233 0%,#04101A 70%)!important;color:#E8F1F7!important;font-family:'Exo 2',Arial,sans-serif!important}
` +
  `section.accent{background:radial-gradient(circle at 80% 20%,rgba(56,189,248,0.25),transparent 45%),linear-gradient(160deg,#0B2233 0%,#04101A 70%)!important}
` +
  `h1,h2,h3,.eyebrow{font-family:'Exo 2',Arial,sans-serif!important;color:#FFFFFF}\n.eyebrow{color:#38BDF8!important}\np,.lede,.small{color:#E8F1F7}\n.foot{color:#8FA6B8!important;font-family:'JetBrains Mono',monospace}`

export const HOUSE_FONTS = [
  'https://fonts.googleapis.com/css2?family=Exo+2:wght@400;600;700;800&family=JetBrains+Mono:wght@400;700&display=swap',
]

export function Slide({ html, css, fonts, width }: { html: string; css: string; fonts: string[]; width?: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [w0, setW] = useState(960)
  const w = width || w0
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 960))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const doc =
    `<!DOCTYPE html><html><head><meta charset="utf-8">${[...fonts, ...HOUSE_FONTS].map(f => `<link rel="stylesheet" href="${f.replace(/"/g, '&quot;')}">`).join('')}` +
    `<style>html,body{margin:0;background:#04101A;overflow:hidden}${css}\n${HOUSE}\nsection{width:1920px;height:1080px;box-sizing:border-box;position:relative;overflow:hidden}aside{display:none}</style></head><body>${html}</body></html>`
  const s = w / 1920
  return (
    <div
      ref={box}
      style={{
        width: width || '100%',
        height: 1080 * s,
        overflow: 'hidden',
        borderRadius: width ? 0 : 6,
        border: width ? 0 : `1px solid ${C.border}`,
        background: '#04101A',
      }}
    >
      <iframe
        title="slide"
        sandbox=""
        srcDoc={doc}
        style={{
          width: 1920,
          height: 1080,
          border: 0,
          transform: `scale(${s})`,
          transformOrigin: '0 0',
          pointerEvents: 'none',
        }}
      />
    </div>
  )
}
