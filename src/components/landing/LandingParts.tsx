'use client'

import { LandingContent, Link, IconName, ICONS, SWATCHES, newId } from './content'
import {
  CSSProperties,
  useRef,
  useEffect,
  KeyboardEvent,
  ReactNode,
  ElementType,
  FocusEvent,
  ClipboardEvent,
} from 'react'

/* ───────────────────────── editing plumbing ───────────────────────── */

export type Update = (fn: (c: LandingContent) => LandingContent) => void

export interface EditApi {
  set: Update
  /** open the button editor for the link at this path */
  editLink: (
    get: (c: LandingContent) => Link,
    put: (c: LandingContent, l: Link) => LandingContent,
    anchor: DOMRect,
  ) => void
}

export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

/** Text that turns into an in-place editor when the page is being edited */
/** One card of a modules, zones or features section, as the editor moves and colours it. */
type SectionItem = { id: string; color?: string; [key: string]: unknown }

export function T({
  v,
  on,
  as: Tag = 'span',
  className,
  style,
  multiline,
  edit,
  hint,
}: {
  v: string
  on?: (s: string) => void
  as?: ElementType
  className?: string
  style?: CSSProperties
  multiline?: boolean
  edit?: EditApi | null
  hint?: string
}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el && edit && document.activeElement !== el && el.innerText !== v) el.innerText = v
  }, [v, edit])
  if (!edit || !on)
    return (
      <Tag className={className} style={style}>
        {v}
      </Tag>
    )
  return (
    <Tag
      ref={ref}
      className={`${className || ''} lv-ed`}
      style={style}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={hint || 'Edit text'}
      aria-multiline={!!multiline}
      data-hint={hint}
      onBlur={(e: FocusEvent<HTMLElement>) => {
        const s = e.currentTarget.innerText.replace(/ /g, ' ').trim()
        if (s !== v) on(s)
      }}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        if (e.key === 'Escape') {
          ;(e.currentTarget as HTMLElement).innerText = v
          ;(e.currentTarget as HTMLElement).blur()
        }
        if (e.key === 'Enter' && !multiline) {
          e.preventDefault()
          ;(e.currentTarget as HTMLElement).blur()
        }
      }}
      onPaste={(e: ClipboardEvent<HTMLElement>) => {
        e.preventDefault()
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
      }}
    />
  )
}

/** A button-style link; while editing, clicking it opens the button editor */
export function A({
  link,
  className,
  edit,
  get,
  put,
}: {
  link: Link
  className: string
  edit?: EditApi | null
  get: (c: LandingContent) => Link
  put: (c: LandingContent, l: Link) => LandingContent
}) {
  if (!edit)
    return (
      <a href={link.href} className={className}>
        {link.label}
      </a>
    )
  return (
    <button
      type="button"
      className={`${className} lv-btn-ed`}
      title="Change button text or where it goes"
      onClick={e => edit.editLink(get, put, (e.currentTarget as HTMLElement).getBoundingClientRect())}
    >
      {link.label}
      <span className="lv-pencil" aria-hidden="true">
        ✎
      </span>
    </button>
  )
}

export function Icon({ name, color }: { name: IconName; color: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] || ICONS.box }}
    />
  )
}

export function Mark({ size, id }: { size: number; id: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 80 80" fill="none">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--a1)" />
          <stop offset="50%" stopColor="var(--a2)" />
          <stop offset="100%" stopColor="var(--a3)" />
        </linearGradient>
      </defs>
      <rect width="80" height="80" rx="10" fill="var(--bg)" />
      <text x="20" y="63" fontFamily="Orbitron,sans-serif" fontWeight="900" fontSize="76" fill={`url(#${id})`}>
        K
      </text>
      <text
        x="3"
        y="73"
        fontFamily="Orbitron,sans-serif"
        fontWeight="900"
        fontSize="15"
        fill="#FFFFFF"
        letterSpacing="2"
        className="notranslate"
      >
        By
      </text>
    </svg>
  )
}

/* Item handles: move, duplicate, colour, remove */
export function ItemTools({
  edit,
  si,
  idx,
  count,
  color,
  extra,
  onRemoveLabel,
}: {
  edit: EditApi
  si: number
  idx: number
  count: number
  color: string
  extra?: ReactNode
  onRemoveLabel: string
}) {
  const items = (c: LandingContent) => (c.sections[si] as unknown as { items: SectionItem[] }).items
  const move = (d: number) =>
    edit.set(c => {
      const n = clone(c)
      const it = items(n)
      const [x] = it.splice(idx, 1)
      it.splice(idx + d, 0, x)
      return n
    })
  return (
    <div className="lv-tools" role="toolbar" aria-label="Card tools">
      <button type="button" aria-label="Move earlier" disabled={idx === 0} onClick={() => move(-1)}>
        ‹
      </button>
      <button type="button" aria-label="Move later" disabled={idx === count - 1} onClick={() => move(1)}>
        ›
      </button>
      <span className="lv-swatches">
        {SWATCHES.slice(0, 6).map(s => (
          <button
            key={s}
            type="button"
            aria-label={`Colour ${s}`}
            className={s.toLowerCase() === color.toLowerCase() ? 'on' : ''}
            style={{ background: s }}
            onClick={() =>
              edit.set(c => {
                const n = clone(c)
                items(n)[idx].color = s
                return n
              })
            }
          />
        ))}
        <label className="lv-more" title="Any colour" style={{ background: color }}>
          <input
            type="color"
            aria-label="Pick any colour"
            value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#38bdf8'}
            onChange={e => {
              const v = e.target.value
              edit.set(c => {
                const n = clone(c)
                items(n)[idx].color = v
                return n
              })
            }}
          />
        </label>
      </span>
      {extra}
      <button
        type="button"
        aria-label="Duplicate"
        onClick={() =>
          edit.set(c => {
            const n = clone(c)
            const it = items(n)
            it.splice(idx + 1, 0, { ...clone(it[idx]), id: newId('i') })
            return n
          })
        }
      >
        ⧉
      </button>
      <button
        type="button"
        aria-label={onRemoveLabel}
        className="lv-danger"
        disabled={count === 1}
        onClick={() =>
          edit.set(c => {
            const n = clone(c)
            items(n).splice(idx, 1)
            return n
          })
        }
      >
        ✕
      </button>
    </div>
  )
}

/* Page styles. Sizes respond to the page's own width (container queries), so the editor's phone preview shows the real phone layout. */
export const CSS = `
.byk-land { container-type: inline-size; container-name: land; margin: 0; font-family: 'Exo 2', sans-serif; background: var(--bg); color: #F1F5F9; min-height: 100%; }
.byk-land * { box-sizing: border-box; }
.byk-land a { color: var(--a1); }
.byk-land :focus-visible { outline: 2px solid var(--a1); outline-offset: 3px; }
.byk-land .gradient-bar { height: 4px; background: linear-gradient(90deg, var(--a1), var(--a2), var(--a3)); }
.byk-land .byk-nav { position: sticky; top: 0; z-index: 20; background: color-mix(in srgb, var(--bg) 92%, transparent); backdrop-filter: blur(12px); border-bottom: 1px solid #0E1420; display: flex; align-items: center; justify-content: space-between; padding: 0 48px; height: 64px; gap: 16px; }
.byk-land .byk-brand { display: flex; align-items: center; gap: 12px; text-decoration: none; }
.byk-land .byk-wordmark { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 18px; letter-spacing: .1em; color: #F1F5F9; }
.byk-land .nav-links { display: flex; align-items: center; gap: 28px; }
.byk-land .nav-link { font-size: 13px; font-weight: 600; letter-spacing: .08em; color: #94A3B8; text-decoration: none; text-transform: uppercase; }
.byk-land .nav-link:hover { color: var(--a1); }
.byk-land .nav-cta, .byk-land .nav-login { font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 11px; letter-spacing: .1em; padding: 9px 20px; border-radius: 4px; text-decoration: none; text-transform: uppercase; cursor: pointer; }
.byk-land .nav-cta { background: var(--a1); color: var(--bg); border: 1px solid var(--a1); }
.byk-land .nav-login { border: 1px solid #334155; color: #94A3B8; background: transparent; }
.byk-land .nav-login:hover { border-color: var(--a1); color: var(--a1); }
.byk-land .hero { min-height: 640px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 80px 48px; text-align: center; position: relative; overflow: hidden; }
.byk-land .hero-grid { position: absolute; inset: 0; background-image: linear-gradient(color-mix(in srgb, var(--a1) 5%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--a1) 5%, transparent) 1px, transparent 1px); background-size: 48px 48px; pointer-events: none; }
.byk-land .hero-glow { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 600px; max-width: 100%; height: 400px; background: radial-gradient(ellipse, color-mix(in srgb, var(--a2) 14%, transparent) 0%, color-mix(in srgb, var(--a3) 6%, transparent) 50%, transparent 70%); pointer-events: none; }
.byk-land .hero > *:not(.hero-grid):not(.hero-glow) { position: relative; }
.byk-land .hero-eyebrow { font-family: 'Share Tech Mono', monospace; font-size: 12px; letter-spacing: .2em; color: var(--a1); text-transform: uppercase; margin: 0 0 24px; }
.byk-land .hero-title { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 68px; line-height: 1.05; letter-spacing: -.02em; color: #F1F5F9; margin: 0 0 20px; max-width: 900px; overflow-wrap: anywhere; }
.byk-land .hero-title-gradient { background: linear-gradient(90deg, var(--a1), var(--a2), var(--a3)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; }
.byk-land .hero-sub { font-size: 18px; color: #94A3B8; max-width: 560px; line-height: 1.65; margin: 0 0 44px; }
.byk-land .hero-actions, .byk-land .cta-actions { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; justify-content: center; position: relative; }
.byk-land .btn-primary { background: linear-gradient(90deg, var(--a1), var(--a2)); color: var(--bg); border: 0; font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 12px; letter-spacing: .1em; padding: 15px 32px; min-height: 48px; border-radius: 4px; text-decoration: none; text-transform: uppercase; display: inline-flex; align-items: center; cursor: pointer; }
.byk-land .btn-ghost { border: 1px solid #334155; background: transparent; color: #94A3B8; font-weight: 600; font-size: 13px; letter-spacing: .05em; padding: 14px 28px; min-height: 48px; border-radius: 4px; text-decoration: none; text-transform: uppercase; display: inline-flex; align-items: center; cursor: pointer; font-family: 'Exo 2', sans-serif; }
.byk-land .btn-ghost:hover { border-color: var(--a1); color: var(--a1); }
.byk-land .lv-sec { position: relative; }
.byk-land .modules-section, .byk-land .features-section { padding: 80px 48px; max-width: 1200px; margin: 0 auto; }
.byk-land .section-label { font-family: 'Share Tech Mono', monospace; font-size: 12px; letter-spacing: .2em; color: var(--a1); text-transform: uppercase; margin: 0 0 12px; }
.byk-land .section-title { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 36px; color: #F1F5F9; margin: 0 0 48px; letter-spacing: -.01em; }
.byk-land .modules-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 16px; }
.byk-land .module-card { background: color-mix(in srgb, var(--bg) 80%, #1a2238); border: 1px solid #0E1420; border-top: 3px solid var(--c); border-radius: 8px; padding: 32px; position: relative; }
.byk-land .module-code { font-family: 'Share Tech Mono', monospace; font-size: 12px; letter-spacing: .15em; margin-bottom: 12px; color: var(--c); }
.byk-land .module-name { font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 20px; color: #F1F5F9; margin: 0 0 10px; }
.byk-land .module-desc { font-size: 15px; color: #94A3B8; line-height: 1.65; margin: 0 0 20px; }
.byk-land .module-features { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.byk-land .module-feature { display: flex; align-items: center; gap: 10px; font-size: 14px; color: #94A3B8; }
.byk-land .feature-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: var(--c); }
.byk-land .cdz-section { padding: 80px 48px; background: color-mix(in srgb, var(--bg) 80%, #1a2238); border-top: 1px solid #0E1420; border-bottom: 1px solid #0E1420; }
.byk-land .cdz-inner { max-width: 1200px; margin: 0 auto; }
.byk-land .cdz-sub { color: #94A3B8; font-size: 16px; max-width: 560px; line-height: 1.65; margin: -28px 0 0; }
.byk-land .cdz-grid { display: grid; grid-template-columns: repeat(5, minmax(0,1fr)); gap: 12px; margin-top: 48px; }
.byk-land .cdz-card { background: var(--bg); border: 1px solid #0E1420; border-radius: 6px; padding: 20px 16px; position: relative; }
.byk-land .cdz-code { font-family: 'Share Tech Mono', monospace; font-size: 20px; margin-bottom: 6px; }
.byk-land .cdz-name { font-size: 13px; color: #94A3B8; }
.byk-land .features-grid { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 24px; }
.byk-land .feature-card { background: color-mix(in srgb, var(--bg) 80%, #1a2238); border: 1px solid #0E1420; border-radius: 8px; padding: 32px; position: relative; }
.byk-land .feature-icon { width: 44px; height: 44px; border-radius: 6px; display: flex; align-items: center; justify-content: center; margin-bottom: 20px; }
.byk-land .feature-title { font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 15px; color: #F1F5F9; margin: 0 0 10px; letter-spacing: .03em; }
.byk-land .feature-text { font-size: 15px; color: #94A3B8; line-height: 1.65; margin: 0; }
.byk-land .cta-section { padding: 100px 48px; text-align: center; overflow: hidden; }
.byk-land .cta-bg { position: absolute; inset: 0; background: radial-gradient(ellipse at center bottom, color-mix(in srgb, var(--a2) 12%, transparent) 0%, transparent 60%); pointer-events: none; }
.byk-land .cta-title { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 48px; color: #F1F5F9; margin: 0 0 20px; position: relative; }
.byk-land .cta-sub { font-size: 17px; color: #94A3B8; margin: 0 0 44px; position: relative; }
.byk-land .footer { border-top: 1px solid #0E1420; padding: 40px 48px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.byk-land .footer-brand { display: flex; align-items: center; gap: 12px; }
.byk-land .footer-name { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 14px; color: #F1F5F9; letter-spacing: .08em; }
.byk-land .footer-tagline, .byk-land .footer-copy { font-family: 'Share Tech Mono', monospace; font-size: 11px; letter-spacing: .14em; color: #64748B; text-transform: uppercase; }
@container land (max-width: 1024px) {
  .byk-land .cdz-grid { grid-template-columns: repeat(3, minmax(0,1fr)); }
  .byk-land .features-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@container land (max-width: 760px) {
  .byk-land .byk-nav { padding: 0 16px; }
  .byk-land .nav-link, .byk-land .nav-cta { display: none; }
  .byk-land .nav-login { min-height: 44px; display: inline-flex; align-items: center; }
  .byk-land .hero { padding: 64px 20px; min-height: 540px; }
  .byk-land .hero-title { font-size: 40px; }
  .byk-land .modules-section, .byk-land .cdz-section, .byk-land .features-section { padding: 56px 20px; }
  .byk-land .section-title { font-size: 26px; margin-bottom: 32px; }
  .byk-land .cdz-sub { margin-top: -16px; }
  .byk-land .modules-grid, .byk-land .features-grid { grid-template-columns: minmax(0,1fr); }
  .byk-land .cdz-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
  .byk-land .cta-section { padding: 72px 20px; }
  .byk-land .cta-title { font-size: 30px; }
  .byk-land .footer { flex-direction: column; padding: 32px 20px; align-items: flex-start; }
}
@container land (max-width: 430px) { .byk-land .hero-title { font-size: 30px; } }
@media (prefers-reduced-motion: reduce) { .byk-land * { scroll-behavior: auto !important; } }

/* ── edit mode ── */
.byk-land.is-editing .byk-nav { position: relative; }
.byk-land.is-editing .lv-ed { outline: 1px dashed transparent; outline-offset: 3px; border-radius: 2px; cursor: text; min-width: 1ch; display: inline-block; transition: outline-color .12s; }
.byk-land.is-editing p.lv-ed, .byk-land.is-editing h2.lv-ed, .byk-land.is-editing h3.lv-ed, .byk-land.is-editing div.lv-ed { display: block; }
.byk-land.is-editing .lv-ed:hover { outline-color: color-mix(in srgb, var(--a1) 60%, transparent); }
.byk-land.is-editing .lv-ed:focus { outline: 2px solid var(--a1); background: color-mix(in srgb, var(--a1) 7%, transparent); }
.byk-land.is-editing .lv-ed:empty::before { content: attr(data-hint); color: #475569; }
.byk-land .lv-btn-ed { position: relative; }
.byk-land .lv-pencil { margin-left: 10px; font-size: 12px; opacity: .55; }
.byk-land .lv-tools, .byk-land .lv-rail { font-family: 'Exo 2', sans-serif; display: flex; align-items: center; gap: 4px; background: #F1F5F9; color: #0F172A; border-radius: 8px; padding: 4px; box-shadow: 0 6px 20px rgba(0,0,0,.35); z-index: 15; }
.byk-land .lv-tools { position: absolute; top: -18px; right: 10px; opacity: 0; pointer-events: none; transition: opacity .12s; }
.byk-land article:hover > .lv-tools, .byk-land .cdz-card:hover > .lv-tools, .byk-land .lv-tools:focus-within { opacity: 1; pointer-events: auto; }
.byk-land .lv-tools button, .byk-land .lv-rail button { border: 0; background: transparent; color: #0F172A; min-width: 30px; height: 30px; border-radius: 6px; cursor: pointer; font-size: 14px; font-family: inherit; padding: 0 8px; }
.byk-land .lv-tools button:hover:not(:disabled), .byk-land .lv-rail button:hover:not(:disabled) { background: #E2E8F0; }
.byk-land .lv-tools button:disabled, .byk-land .lv-rail button:disabled { opacity: .3; cursor: default; }
.byk-land .lv-tools .lv-danger, .byk-land .lv-rail .lv-danger { color: #DC2626; }
.byk-land .lv-tools select { height: 30px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 12px; background: #fff; color: #0F172A; }
.byk-land .lv-swatches { display: flex; align-items: center; gap: 3px; padding: 0 4px; border-left: 1px solid #CBD5E1; border-right: 1px solid #CBD5E1; }
.byk-land .lv-swatches button { min-width: 18px !important; width: 18px; height: 18px !important; border-radius: 50% !important; padding: 0 !important; border: 2px solid #fff !important; box-shadow: 0 0 0 1px #CBD5E1; }
.byk-land .lv-swatches button.on { box-shadow: 0 0 0 2px #0F172A; }
.byk-land .lv-more { width: 18px; height: 18px; border-radius: 50%; border: 2px dashed #fff; box-shadow: 0 0 0 1px #94A3B8; cursor: pointer; position: relative; overflow: hidden; }
.byk-land .lv-more input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.byk-land .lv-rail { position: absolute; top: 10px; left: 10px; opacity: .2; transition: opacity .12s; font-size: 12px; }
.byk-land .lv-sec:hover > .lv-rail, .byk-land .lv-rail:focus-within { opacity: 1; }
.byk-land .lv-navlabel { display: flex; align-items: center; gap: 6px; padding: 0 6px; border-left: 1px solid #CBD5E1; border-right: 1px solid #CBD5E1; color: #475569; }
.byk-land .lv-navlabel input { width: 96px; height: 28px; border: 1px solid #CBD5E1; border-radius: 6px; padding: 0 6px; font-size: 12px; color: #0F172A; background: #fff; }
.byk-land .lv-add-card { border: 1.5px dashed #334155; background: transparent; color: #94A3B8; border-radius: 8px; min-height: 96px; cursor: pointer; font-family: 'Exo 2', sans-serif; font-size: 14px; font-weight: 600; }
.byk-land .lv-add-card:hover { border-color: var(--a1); color: var(--a1); }
.byk-land .lv-add-inline { border: 0; background: transparent; color: var(--a1); cursor: pointer; font-size: 13px; padding: 4px 0; font-family: inherit; }
.byk-land .lv-hidden { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 0 48px; padding: 12px 16px; border: 1px dashed #334155; border-radius: 8px; color: #64748B; font-size: 13px; }
.byk-land .lv-hidden button { border: 1px solid #334155; background: transparent; color: #CBD5E1; border-radius: 6px; padding: 8px 12px; cursor: pointer; font-family: inherit; }
`
