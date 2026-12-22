'use client'

import { useT, useLocale } from '@/infra/i18n/client'
import { useToast, mono, errMsg, exo, C, PageHeader, Panel } from '@/shared/ui/kit'
import { useState, useRef, useEffect, type CSSProperties, type ReactNode, useMemo } from 'react'
import { appDocsList, appDocGet, appDocPublish, appDocWatchRunNow } from '../data/documents'
import { createClient } from '@/infra/supabase/client'
import { AUDS, Tick, LiveMap, Slide, cleanHtml } from './DocsLibraryParts'
import type { Doc, Full, Aud, Sec } from './DocsLibraryParts'

export default function DocsLibrary() {
  const t = useT()
  const locale = useLocale()
  const { flash, node: toast } = useToast()
  const [docs, setDocs] = useState<Doc[] | null>(null)
  const [canPublish, setCanPublish] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [full, setFull] = useState<Full | null>(null)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [view, setView] = useState<'read' | 'present'>('read')
  // presentation preview window (same idea as the document settings OUTPUT PREVIEW): grey box, slides at one scale
  const vbox = useRef<HTMLDivElement>(null)
  const [vw, setVw] = useState(900)
  const [actual, setActual] = useState(false)
  useEffect(() => {
    const el = vbox.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setVw(el.clientWidth || 900))
    ro.observe(el)
    return () => ro.disconnect()
  }, [view, full])
  const zoom = actual ? 1 : Math.max(0.3, Math.min(1, (vw - 34) / 1280))
  const frame = (key: string, label: string, node: ReactNode, extra?: ReactNode) => (
    <div key={key} className="byk-frame" style={{ width: 1280 * zoom, margin: '0 auto 18px' }}>
      <div
        className="byk-frame-l"
        style={{
          fontFamily: mono,
          fontSize: 11,
          color: '#E5E7EB',
          textAlign: 'center',
          marginBottom: 6,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <span>{label}</span>
        {extra}
      </div>
      <div className="byk-zoom" style={{ zoom, boxShadow: '0 4px 18px rgba(0,0,0,.45)' } as CSSProperties}>
        {node}
      </div>
    </div>
  )
  const [watch, setWatch] = useState<{
    last_run_at: string | null
    changed: number
    added: number
    open: number
  } | null>(null)
  const body = useRef<HTMLDivElement>(null)

  const load = async () => {
    const { data, error } = await appDocsList(createClient(), { p_lang: locale })
    if (error) {
      flash(errMsg(error), false)
      setDocs([])
      return
    }
    const list = (data?.docs || []) as Doc[]
    setDocs(list)
    setCanPublish(!!data?.can_publish)
    setWatch(data?.watch || null)
    const want = new URLSearchParams(window.location.search).get('doc')
    setCode(c => c || (want && list.some(d => d.code === want) ? want : list[0]?.code || null))
  }
  useEffect(() => {
    load()
  }, [locale]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!code) {
      setFull(null)
      return
    }
    let live = true
    setFull(null)
    appDocGet(createClient(), { p_code: code, p_lang: locale }).then(({ data, error }) => {
      if (!live) return
      if (error) {
        flash(errMsg(error), false)
        return
      }
      setFull(data as Full)
    })
    try {
      const u = new URL(window.location.href)
      u.searchParams.set('doc', code)
      window.history.replaceState(null, '', u.toString())
    } catch {}
    return () => {
      live = false
    }
  }, [code, locale]) // eslint-disable-line react-hooks/exhaustive-deps

  // Links between documents open inside this page.
  useEffect(() => {
    const el = body.current
    if (!el) return
    const on = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a') as HTMLAnchorElement | null
      if (!a) return
      const m = /[?&]doc=([a-z0-9_]+)/.exec(a.getAttribute('href') || '')
      if (m && (a.getAttribute('href') || '').startsWith('/documentation')) {
        e.preventDefault()
        setCode(m[1])
        window.scrollTo(0, 0)
      } else if (/^https?:/.test(a.getAttribute('href') || '')) {
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
      }
    }
    el.addEventListener('click', on)
    return () => el.removeEventListener('click', on)
  }, [full])

  /** Tick or untick one audience on some sections; the list and the open document follow. */
  const publish = async (ids: string[], aud: Aud, on: boolean) => {
    if (!ids.length) return
    setBusy(true)
    const { error } = await appDocPublish(createClient(), { p_section_ids: ids, p_audience: aud, p_on: on })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const col = AUDS.find(a => a.key === aud)!.col
    const set = new Set(ids)
    const fix = (s: Sec) => (set.has(s.id) ? { ...s, [col]: on } : s)
    setDocs(ds => (ds || []).map(d => ({ ...d, sections: d.sections.map(fix) })))
    setFull(f => (f ? { ...f, sections: f.sections.map(fix) } : f))
    flash(on ? t('Published.') : t('Unpublished.'))
  }

  const checkNow = async () => {
    setBusy(true)
    const { data, error } = await appDocWatchRunNow(createClient())
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(
      data?.queued
        ? t('Check started. Documents update by themselves in the next minutes.')
        : t('A check is already running.'),
    )
    load()
  }

  const groups = useMemo(() => {
    const out: { no: number; title: string; docs: Doc[] }[] = []
    const needle = q.trim().toLowerCase()
    ;(docs || [])
      .filter(
        d =>
          !needle || [d.title, t(d.title), d.group_title, t(d.group_title)].some(x => x.toLowerCase().includes(needle)),
      )
      .forEach(d => {
        let g = out.find(x => x.no === d.group_no)
        if (!g) {
          g = { no: d.group_no, title: d.group_title, docs: [] }
          out.push(g)
        }
        g.docs.push(d)
      })
    return out
  }, [docs, q]) // eslint-disable-line react-hooks/exhaustive-deps

  const curGroup = useMemo(() => {
    const cur = (docs || []).find(d => d.code === code)
    return cur ? { no: cur.group_no, docs: (docs || []).filter(d => d.group_no === cur.group_no) } : null
  }, [docs, code])

  if (!docs) return <div style={{ padding: 32, fontFamily: exo, color: C.muted }}>{t('Loading…')}</div>

  const ticks = (secs: Sec[], small = false) => (
    <span
      style={{ display: 'inline-flex', gap: small ? 6 : 10, alignItems: 'center' }}
      onClick={e => e.stopPropagation()}
    >
      {AUDS.map(a => {
        const n = secs.filter(s => s[a.col]).length
        return (
          <label
            key={a.key}
            title={`${t(a.label)}: ${t(a.who)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              fontFamily: mono,
              fontSize: 10,
              color: a.color,
              cursor: 'pointer',
            }}
          >
            <Tick
              on={n > 0 && n === secs.length}
              some={n > 0}
              color={a.color}
              disabled={busy}
              title={`${t(a.label)}: ${t(a.who)}`}
              onChange={v =>
                publish(
                  secs.map(s => s.id),
                  a.key,
                  v,
                )
              }
            />
            {a.short}
          </label>
        )
      })}
    </span>
  )
  const shown = (s: Sec) => s.to_clients || s.to_users || s.to_admins
  const card: CSSProperties = { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8 }

  return (
    <div>
      {toast}
      <PageHeader
        kicker="LIBRARY"
        title="DOCUMENTATION"
        sub={
          canPublish
            ? 'EVERY BYKONSOL DOCUMENT. TICK A BOX TO PUBLISH A WHOLE DOCUMENT OR ONE SECTION'
            : 'BYKONSOL GUIDES AND DOCUMENTS SHARED WITH YOU'
        }
      />
      {!docs.length ? (
        <Panel>
          <div style={{ padding: 24, fontFamily: exo, color: C.muted }}>
            {t('No documents have been shared with you yet.')}
          </div>
        </Panel>
      ) : (
        <div
          className="byk-docs-split"
          style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}
        >
          <div
            className="byk-docs-nav"
            style={{
              ...card,
              width: 280,
              maxWidth: '100%',
              flexShrink: 0,
              padding: 10,
              position: 'sticky',
              top: 70,
              maxHeight: 'calc(100vh - 90px)',
              overflowY: 'auto',
            }}
          >
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder={t('Search documents')}
              aria-label={t('Search documents')}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                background: 'transparent',
                color: C.text,
                border: `1px solid ${C.border}`,
                borderRadius: 4,
                fontFamily: exo,
                fontSize: 12,
                padding: '6px 8px',
                marginBottom: 8,
              }}
            />
            {groups.map(g => {
              const active = g.docs.some(d => d.code === code)
              const go = () => {
                if (!active) setCode(g.docs[0].code)
              }
              return (
                <div
                  key={g.no}
                  onClick={go}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter') go()
                  }}
                  style={{
                    padding: '9px 10px',
                    marginBottom: 2,
                    borderRadius: 6,
                    cursor: 'pointer',
                    fontFamily: exo,
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    color: active ? C.text : C.muted,
                    background: active ? 'rgba(56,189,248,0.10)' : 'transparent',
                    borderLeft: `3px solid ${active ? C.blue : 'transparent'}`,
                  }}
                >
                  {g.no}. {t(g.title).toUpperCase()}
                </div>
              )
            })}
            {canPublish && (
              <div
                style={{
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: `1px solid ${C.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  fontFamily: exo,
                }}
              >
                <span style={{ color: C.faint, fontSize: 11, lineHeight: 1.5 }}>
                  {t('Automatic update')}:{' '}
                  {watch?.last_run_at ? new Date(watch.last_run_at).toLocaleString() : t('not run yet')}
                  {watch && watch.open > 0
                    ? ` · ${t('running')} (${watch.open})`
                    : watch?.last_run_at
                      ? ` · ${watch.changed} ${t('changed')}, ${watch.added} ${t('added')}`
                      : ''}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={checkNow}
                  style={{
                    alignSelf: 'flex-start',
                    fontFamily: exo,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    padding: '5px 10px',
                    borderRadius: 4,
                    cursor: 'pointer',
                    border: `1px solid ${C.blue}`,
                    background: 'transparent',
                    color: C.blue,
                  }}
                >
                  {t('CHECK NOW')}
                </button>
              </div>
            )}
          </div>

          <div ref={body} className="byk-docs-body" style={{ flex: 1, minWidth: 320 }}>
            {!full ? (
              <div style={{ padding: 32, fontFamily: exo, color: C.muted }}>{t('Loading…')}</div>
            ) : (
              <div>
                {curGroup && curGroup.docs.length > 1 && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                    {curGroup.docs.map(d => (
                      <button
                        key={d.code}
                        type="button"
                        onClick={() => setCode(d.code)}
                        style={{
                          fontFamily: exo,
                          fontSize: 12,
                          fontWeight: 600,
                          padding: '6px 12px',
                          borderRadius: 16,
                          cursor: 'pointer',
                          border: `1px solid ${d.code === code ? C.blue : C.border}`,
                          background: d.code === code ? 'rgba(56,189,248,0.14)' : 'transparent',
                          color: d.code === code ? C.text : C.muted,
                        }}
                      >
                        {t(d.title)}
                      </button>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
                  <div style={{ fontFamily: exo, fontSize: 22, fontWeight: 700, color: C.text }}>{t(full.title)}</div>
                  <span style={{ flex: 1 }} />
                  {full.kind === 'text' &&
                    (['read', 'present'] as const).map(v => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setView(v)}
                        style={{
                          fontFamily: exo,
                          fontSize: 11,
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          padding: '5px 10px',
                          borderRadius: 4,
                          cursor: 'pointer',
                          border: `1px solid ${view === v ? C.blue : C.border}`,
                          background: view === v ? 'rgba(56,189,248,0.14)' : 'transparent',
                          color: view === v ? C.text : C.muted,
                        }}
                      >
                        {v === 'read' ? t('READ') : t('PRESENTATION')}
                      </button>
                    ))}
                  {((full.kind === 'text' && view === 'present') || full.kind === 'slides') && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      style={{
                        fontFamily: exo,
                        fontSize: 11,
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        padding: '5px 10px',
                        borderRadius: 4,
                        cursor: 'pointer',
                        border: `1px solid ${C.green}`,
                        background: 'transparent',
                        color: C.green,
                      }}
                    >
                      {t('DOWNLOAD PDF')}
                    </button>
                  )}
                  {canPublish && (
                    <>
                      <span style={{ fontFamily: exo, fontSize: 12, color: C.muted }}>{t('Whole document')}</span>
                      {ticks(full.sections)}
                    </>
                  )}
                </div>
                {full.kind === 'live' && <LiveMap />}
                {((full.kind === 'text' && view === 'present') || full.kind === 'slides') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontFamily: exo,
                          fontSize: 12,
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          color: C.blue,
                        }}
                      >
                        {t('PRESENTATION')}
                      </span>
                      <span style={{ fontFamily: exo, fontSize: 12, color: C.muted }}>
                        16:9 · {full.kind === 'slides' ? full.sections.length : full.sections.length + 1} {t('slides')}
                      </span>
                      <label
                        style={{
                          marginInlineStart: 'auto',
                          display: 'flex',
                          gap: 6,
                          alignItems: 'center',
                          fontFamily: exo,
                          fontSize: 12,
                          color: C.muted,
                        }}
                      >
                        <input type="checkbox" checked={actual} onChange={e => setActual(e.target.checked)} />
                        {t('Actual size (100%)')}
                      </label>
                    </div>
                    <div
                      ref={vbox}
                      className="byk-viewer"
                      style={{
                        width: '100%',
                        maxHeight: '82vh',
                        overflow: 'auto',
                        background: '#525659',
                        borderRadius: 6,
                        padding: 16,
                        boxSizing: 'border-box',
                      }}
                    >
                      {full.kind === 'slides' ? (
                        <div className="byk-print">
                          {full.sections.map((s, i) =>
                            frame(
                              s.id,
                              i + 1 + ' / ' + full.sections.length,
                              <div className="byk-pslide" style={{ width: 1280, height: 720, overflow: 'hidden' }}>
                                {s.body ? (
                                  <Slide
                                    html={s.body}
                                    css={full.style || ''}
                                    fonts={full.meta?.fonts || []}
                                    width={1280}
                                  />
                                ) : null}
                              </div>,
                              canPublish ? ticks([s]) : null,
                            ),
                          )}
                        </div>
                      ) : (
                        <div className="byk-print">
                          {frame(
                            'cover',
                            '1 / ' + (full.sections.length + 1),
                            <div className="byk-slide byk-cover">
                              <div className="byk-slide-top">
                                <span>{t(full.group_title).toUpperCase()}</span>
                                <span>BYKONSOL</span>
                              </div>
                              <div
                                style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}
                              >
                                <div className="byk-cover-t">{t(full.title)}</div>
                                <div className="byk-cover-s">
                                  {full.sections
                                    .filter(s => s.level <= 2)
                                    .map(s => s.heading)
                                    .slice(0, 8)
                                    .join(' · ')}
                                </div>
                              </div>
                              <div className="byk-slide-foot">
                                <span>{t('LOGISTICS ORCHESTRATION')}</span>
                                <span>{new Date().toLocaleDateString()}</span>
                              </div>
                            </div>,
                          )}
                          {full.sections.map((s, i) =>
                            frame(
                              s.id,
                              i + 2 + ' / ' + (full.sections.length + 1),
                              <div className="byk-slide">
                                <div className="byk-slide-top">
                                  <span>{t(full.title)}</span>
                                  <span>BYKONSOL</span>
                                </div>
                                <div className="byk-slide-h">
                                  {s.level === 1 && s.heading === 'Introduction' ? t('Introduction') : s.heading}
                                </div>
                                <div
                                  className="byk-doc byk-slide-b"
                                  dangerouslySetInnerHTML={{ __html: cleanHtml(s.body) }}
                                />
                                <div className="byk-slide-foot">
                                  <span>{t(full.group_title)}</span>
                                  <span>
                                    {i + 2} / {full.sections.length + 1}
                                  </span>
                                </div>
                              </div>,
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {full.kind !== 'live' && full.kind !== 'slides' && !(full.kind === 'text' && view === 'present') && (
                  <div>
                    {full.sections.map(s => (
                      <div
                        key={s.id}
                        id={'s' + s.sort_order}
                        className={full.kind === 'slides' ? 'byk-pslide' : undefined}
                        style={{
                          ...card,
                          padding: full.kind === 'text' ? '14px 18px' : 10,
                          marginBottom: 12,
                          opacity: canPublish && !shown(s) ? 0.82 : 1,
                        }}
                      >
                        {(canPublish || full.kind !== 'page') && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: s.body ? 8 : 0 }}>
                            <div
                              style={{
                                fontFamily: exo,
                                fontWeight: 700,
                                color: s.level === 3 ? C.muted : C.text,
                                fontSize: s.level === 3 ? 14 : 16,
                                paddingLeft: s.level === 3 ? 14 : 0,
                              }}
                            >
                              {full.kind === 'slides' && (
                                <span style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginRight: 8 }}>
                                  {s.sort_order}
                                </span>
                              )}
                              {full.kind === 'page'
                                ? t('Whole page')
                                : s.level === 1 && s.heading === 'Introduction'
                                  ? t('Introduction')
                                  : s.heading}
                            </div>
                            <span style={{ flex: 1 }} />
                            {canPublish && ticks([s])}
                          </div>
                        )}
                        {full.kind === 'text' && (
                          <div className="byk-doc" dangerouslySetInnerHTML={{ __html: cleanHtml(s.body) }} />
                        )}
                        {full.kind === 'slides' && s.body && (
                          <Slide html={s.body} css={full.style || ''} fonts={full.meta?.fonts || []} />
                        )}
                        {full.kind === 'page' && s.body && (
                          <iframe
                            title={full.title}
                            sandbox="allow-scripts allow-popups"
                            srcDoc={s.body}
                            style={{
                              width: '100%',
                              height: 'calc(100vh - 160px)',
                              minHeight: 520,
                              border: `1px solid ${C.border}`,
                              borderRadius: 6,
                              background: '#fff',
                            }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <style>{`
.byk-doc{font-family:${exo};font-size:14px;line-height:1.65;color:${C.text}}
.byk-doc p{margin:0 0 10px}
.byk-doc ul,.byk-doc ol{margin:0 0 10px;padding-left:22px}
.byk-doc li{margin:2px 0}
.byk-doc a{color:${C.blue}}
.byk-doc code{font-family:${mono};font-size:12px;background:rgba(148,163,184,0.12);padding:1px 4px;border-radius:3px}
.byk-doc table{border-collapse:collapse;width:100%;margin:6px 0 12px;font-size:13px;display:block;overflow-x:auto}
.byk-doc th,.byk-doc td{border:1px solid ${C.border};padding:6px 8px;text-align:start;vertical-align:top}
.byk-doc th{background:rgba(56,189,248,0.08);font-weight:700}
.byk-doc h4,.byk-doc h5{margin:10px 0 6px}
.byk-doc em{color:${C.muted}}
.byk-doc img,.byk-doc svg{max-width:100%;height:auto}
.ig-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:8px 0 14px}
.ig-stat{border:1px solid ${C.border};border-radius:10px;padding:12px 14px;background:rgba(56,189,248,0.06)}
.ig-stat b{display:block;font-family:${mono};font-size:26px;line-height:1.2;color:${C.blue}}
.ig-stat span{font-size:12px;color:${C.muted}}
.byk-doc ol.ig-steps{list-style:none;counter-reset:igs;padding:0;margin:8px 0 14px}
.ig-steps li{counter-increment:igs;position:relative;padding:8px 12px 8px 48px;margin:0 0 8px;border:1px solid ${C.border};border-radius:8px}
.ig-steps li::before{content:counter(igs);position:absolute;left:10px;top:8px;width:26px;height:26px;border-radius:50%;background:${C.blue};color:#04101A;font-weight:800;text-align:center;line-height:26px;font-family:${mono}}
.ig-flow{display:flex;flex-wrap:wrap;align-items:center;gap:6px 30px;margin:8px 0 14px}
.ig-flow>span{position:relative;border:1px solid ${C.blue};border-radius:20px;padding:6px 14px;font-weight:600;background:rgba(56,189,248,0.08)}
.ig-flow>span:not(:last-child)::after{content:'→';position:absolute;right:-22px;top:50%;transform:translateY(-50%);color:${C.faint};font-weight:700}
.ig-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin:8px 0 14px}
.ig-card{border:1px solid ${C.border};border-top:3px solid ${C.blue};border-radius:8px;padding:10px 12px;background:rgba(148,163,184,0.04)}
.ig-card h5{margin:0 0 6px;font-size:14px}
.ig-card p:last-child{margin-bottom:0}
.ig-callout{border-left:4px solid ${C.blue};background:rgba(56,189,248,0.08);padding:10px 14px;border-radius:6px;margin:8px 0 14px}
.ig-callout.ig-tip{border-left-color:#22C55E;background:rgba(34,197,94,0.08)}
.ig-callout.ig-warn{border-left-color:#FBBF24;background:rgba(251,191,36,0.08)}
.ig-bars{margin:8px 0 14px}
.ig-bar{display:grid;grid-template-columns:minmax(90px,180px) 1fr 56px;gap:10px;align-items:center;margin:5px 0;font-size:13px}
.ig-bar i{display:block;height:10px;border-radius:5px;background:linear-gradient(90deg,${C.blue} calc(var(--v,0) * 1%),rgba(148,163,184,0.15) 0)}
.ig-bar b{font-family:${mono};text-align:end}
.byk-slide{position:relative;width:1280px;min-height:720px;box-sizing:border-box;display:flex;flex-direction:column;padding:36px 56px 28px;margin:0;border:0;background:linear-gradient(160deg,#0B2233 0%,#04101A 70%);color:#E8F1F7;overflow:hidden}
.byk-slide-top,.byk-slide-foot{display:flex;justify-content:space-between;font-family:${mono};font-size:13px;letter-spacing:0.08em;color:#8FA6B8}
.byk-slide-top{padding-bottom:12px;border-bottom:1px solid rgba(148,163,184,0.35);margin-bottom:22px}
.byk-slide-top span:last-child{color:#38BDF8;font-weight:700}
.byk-slide-h{font-family:${exo};font-size:34px;font-weight:800;margin:0 0 18px;color:#FFFFFF}
.byk-slide-b{flex:1;font-size:19px;line-height:1.55}
.byk-slide-foot{padding-top:12px;border-top:1px solid rgba(148,163,184,0.35);margin-top:18px}
.byk-cover{background:radial-gradient(circle at 80% 20%,rgba(56,189,248,0.25),transparent 45%),linear-gradient(160deg,#0B2233 0%,#04101A 70%);min-height:720px}
.byk-cover-t{font-family:${exo};font-size:56px;font-weight:800;line-height:1.15;margin-bottom:18px;color:#FFFFFF}
.byk-cover-s{font-family:${exo};font-size:18px;color:#B8CAD8;line-height:1.6}
.byk-slide .byk-doc{color:#E8F1F7;font-size:19px}
.byk-slide .byk-doc b,.byk-slide .byk-doc strong,.byk-slide .byk-doc h4,.byk-slide .byk-doc h5,.byk-slide .byk-doc th{color:#FFFFFF}
.byk-slide .byk-doc em,.byk-slide .ig-stat span{color:#B8CAD8}
.byk-slide .byk-doc a,.byk-slide .ig-stat b{color:#38BDF8}
.byk-slide .byk-doc table{font-size:16px}
.byk-slide .byk-doc th,.byk-slide .byk-doc td,.byk-slide .ig-stat,.byk-slide .ig-steps li,.byk-slide .ig-card{border-color:rgba(148,163,184,0.35)}
.byk-slide .ig-flow>span:not(:last-child)::after{color:#8FA6B8}
.byk-slide .byk-doc code{background:rgba(148,163,184,0.2);color:#E8F1F7}
@media print{
  @page{size:13.333in 7.5in;margin:0}
  body *{visibility:hidden}
  .byk-print,.byk-print *{visibility:visible}
  .byk-print{position:absolute;left:0;top:0;width:13.333in}
  .byk-viewer{max-height:none!important;overflow:visible!important;background:none!important;padding:0!important}
  .byk-frame{width:auto!important;margin:0!important}
  .byk-frame-l{display:none!important}
  .byk-zoom{zoom:1!important;box-shadow:none!important}
  .byk-slide,.byk-pslide{width:13.333in;min-height:7.5in;margin:0!important;border-radius:0!important;break-after:page;page-break-after:always;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .byk-pslide{border:0!important;padding:0!important}
  .byk-pslide input{display:none}
}`}</style>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
