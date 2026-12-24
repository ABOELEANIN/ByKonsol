'use client'

import { LandingContent, Link, SWATCHES, newId, editable } from './content'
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

/** What stands in the editor. innerText gives the letters as they look: a line shown in capitals would be saved in capitals */
const written = (el: HTMLElement, multiline?: boolean) =>
  (multiline ? el.innerText : el.textContent || '').replace(/\u00a0/g, ' ').trim()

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
    if (el && edit && document.activeElement !== el && written(el, multiline) !== v) el.innerText = v
  }, [v, edit, multiline])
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
        const s = written(e.currentTarget, multiline)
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
  const items = (c: LandingContent) => editable(c.sections[si]).items as SectionItem[]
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
