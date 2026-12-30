'use client'

import { useT } from '@/infra/i18n/client'
import { mono, exo, C } from '@/shared/ui/kit'
import { useState, useRef, useEffect, type CSSProperties, type ReactNode } from 'react'
import { dayText } from '@/shared/lib/when'
import { DocsTicks } from './DocsTicks'
import { Slide, cleanHtml } from './DocsLibraryParts'
import type { Full } from './DocsLibraryParts'
import type { DocsLibraryModel } from './useDocsLibrary'

/** One slide at the scale of the window, with its number above it. */
function Frame({
  zoom,
  label,
  extra,
  children,
}: {
  zoom: number
  label: string
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="byk-frame" style={{ width: 1280 * zoom, margin: '0 auto 18px' }}>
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
        {children}
      </div>
    </div>
  )
}

/** A document that was made as slides. */
function Deck({ m, full, zoom }: { m: DocsLibraryModel; full: Full; zoom: number }) {
  return (
    <div className="byk-print">
      {full.sections.map((s, i) => (
        <Frame
          key={s.id}
          zoom={zoom}
          label={i + 1 + ' / ' + full.sections.length}
          extra={m.canPublish ? <DocsTicks m={m} secs={[s]} /> : null}
        >
          <div className="byk-pslide" style={{ width: 1280, height: 720, overflow: 'hidden' }}>
            {s.body ? <Slide html={s.body} css={full.style || ''} fonts={full.meta?.fonts || []} width={1280} /> : null}
          </div>
        </Frame>
      ))}
    </div>
  )
}

/** A text document as slides: a cover, then one slide per section. */
function TextSlides({ full, zoom }: { full: Full; zoom: number }) {
  const t = useT()
  return (
    <div className="byk-print">
      <Frame zoom={zoom} label={'1 / ' + (full.sections.length + 1)}>
        <div className="byk-slide byk-cover">
          <div className="byk-slide-top">
            <span>{t(full.group_title).toUpperCase()}</span>
            <span>MyLogistics</span>
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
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
            <span>{dayText(Date.now())}</span>
          </div>
        </div>
      </Frame>
      {full.sections.map((s, i) => (
        <Frame key={s.id} zoom={zoom} label={i + 2 + ' / ' + (full.sections.length + 1)}>
          <div className="byk-slide">
            <div className="byk-slide-top">
              <span>{t(full.title)}</span>
              <span>MyLogistics</span>
            </div>
            <div className="byk-slide-h">
              {s.level === 1 && s.heading === 'Introduction' ? t('Introduction') : s.heading}
            </div>
            <div className="byk-doc byk-slide-b" dangerouslySetInnerHTML={{ __html: cleanHtml(s.body) }} />
            <div className="byk-slide-foot">
              <span>{t(full.group_title)}</span>
              <span>
                {i + 2} / {full.sections.length + 1}
              </span>
            </div>
          </div>
        </Frame>
      ))}
    </div>
  )
}

/** The slides of the open document, made to fit the window or at their real size. */
export function DocsPresentation({ m, full }: { m: DocsLibraryModel; full: Full }) {
  const t = useT()
  // presentation preview window (same idea as the document settings OUTPUT PREVIEW): grey box, slides at one scale
  const vbox = useRef<HTMLDivElement>(null)
  const [vw, setVw] = useState(900)
  const { actual, setActual } = m
  useEffect(() => {
    const el = vbox.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setVw(el.clientWidth || 900))
    ro.observe(el)
    return () => ro.disconnect()
  }, [full])
  const zoom = actual ? 1 : Math.max(0.3, Math.min(1, (vw - 34) / 1280))

  return (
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
        {full.kind === 'slides' ? <Deck m={m} full={full} zoom={zoom} /> : <TextSlides full={full} zoom={zoom} />}
      </div>
    </div>
  )
}
