'use client'
// Document settings (owner 15 Dec 2026): the Logistics Manager / Logistics Director sets the header, footer,
// company stamp and watermark of the company's generated documents, with a live output preview.
// 16 Dec: per document type (invoice, packing list, bill of lading ...) own paper size, orientation and, if wanted, own design.
import { errorText } from '@/shared/lib/format'
import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { docTypesOf, type DocSettings } from '../lib/doc-letterhead'

export const ACC = '#0EA5E9'
export const lab: CSSProperties = {
  fontFamily: "'Poppins',sans-serif",
  fontSize: 11,
  letterSpacing: '0.08em',
  color: C.sec,
  textTransform: 'uppercase',
}
export const card: CSSProperties = {
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 10,
  padding: 14,
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
}
export const inp: CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
  width: '100%',
  boxSizing: 'border-box',
}
export const chk: CSSProperties = {
  display: 'flex',
  gap: 6,
  alignItems: 'center',
  fontFamily: exo,
  fontSize: 12,
  color: C.sec,
}
export const row: CSSProperties = { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }
export type Co = { id: string; name: string }
export type Got = {
  organization_id: string
  organization_name: string
  can_edit: boolean
  settings: DocSettings
  saved: boolean
  updated_at: string | null
  company: { name?: string; name_local?: string; tax_id?: string; email?: string; phone?: string; country?: string }
}

// Sample document texts: shown hidden on the page so the app's translation layer turns them into the user's language
export const SAMPLE = [
  'SAMPLE DOCUMENT',
  'To',
  'Date',
  'Reference',
  'Goods/service',
  'Description',
  'Quantity',
  'Amount',
  'Total',
  'This is a preview. Every document the app generates for this organization uses this header, footer, stamp and watermark.',
  'Page',
  'of',
  'Printed',
  'Printed by',
]

export function Fld({
  label,
  children,
  w,
  group,
}: {
  label: string
  children: ReactNode
  w?: number | string
  /** Holds several buttons: a label would give its name to the first of them only */
  group?: boolean
}) {
  const Box = group ? 'div' : 'label'
  return (
    <Box
      {...(group ? { role: 'group', 'aria-label': label } : {})}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        flex: w ? `0 0 ${typeof w === 'number' ? w + 'px' : w}` : '1 1 0px',
        minWidth: w ? 0 : 'min(180px, 100%)',
      }}
    >
      <span style={lab}>{label}</span>
      {children}
    </Box>
  )
}
/** A box for a number. An empty box or a lone minus sign is no number yet, so nothing changes until there is one. */
export function Num({
  value,
  onChange,
  min,
  max,
}: {
  value: number
  onChange: (n: number) => void
  min: number
  max: number
}) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <input
      type="number"
      min={min}
      max={max}
      style={inp}
      value={typed ?? value}
      onChange={e => {
        setTyped(e.target.value)
        if (e.target.value !== '') onChange(Number(e.target.value))
      }}
      onBlur={() => setTyped(null)}
    />
  )
}
export function Sec({
  title,
  children,
  on,
  setOn,
  same,
  locked,
}: {
  title: string
  children: ReactNode
  on?: boolean
  setOn?: (v: boolean) => void
  same?: ReactNode
  locked?: boolean
}) {
  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ ...lab, color: ACC, fontSize: 12 }}>{title}</span>
        <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 14, alignItems: 'center' }}>
          {same}
          {setOn && !locked && (
            <label
              style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: exo, fontSize: 12, color: C.sec }}
            >
              <input type="checkbox" checked={!!on} onChange={e => setOn(e.target.checked)} />
              Show
            </label>
          )}
        </span>
      </div>
      {locked ? (
        <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
          This document type uses the organization default. Untick the box to give it its own.
        </div>
      ) : (
        (on === undefined || on) && children
      )}
    </div>
  )
}

/** Reads a picture and makes it small enough to keep with the settings (keeps transparency). */
function readImage(file: File, max = 900): Promise<string> {
  return new Promise((res, rej) => {
    if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.type)) {
      rej(new Error('Use a PNG, JPG, WEBP, GIF or SVG picture'))
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      rej(new Error('The picture is larger than 8 MB'))
      return
    }
    const fr = new FileReader()
    fr.onerror = () => rej(new Error('This file cannot be read'))
    fr.onload = () => {
      const src = String(fr.result || '')
      if (file.type === 'image/svg+xml') {
        if (src.length > 600000) rej(new Error('The picture is larger than 8 MB'))
        else res(src)
        return
      }
      const im = new Image()
      im.onerror = () => rej(new Error('This file cannot be read'))
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.width, im.height))
        const cv = document.createElement('canvas')
        cv.width = Math.max(1, Math.round(im.width * k))
        cv.height = Math.max(1, Math.round(im.height * k))
        const cx = cv.getContext('2d')
        if (!cx) {
          res(src)
          return
        }
        cx.drawImage(im, 0, 0, cv.width, cv.height)
        const png = cv.toDataURL('image/png')
        res(file.type === 'image/jpeg' && png.length > 400000 ? cv.toDataURL('image/jpeg', 0.88) : png)
      }
      im.src = src
    }
    fr.readAsDataURL(file)
  })
}

export function Pic({
  label,
  value,
  onChange,
  onError,
  disabled,
}: {
  label: string
  value?: string
  onChange: (v: string) => void
  onError: (m: string) => void
  disabled?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <Fld label={label} w={190} group>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <div
          style={{
            width: 64,
            height: 44,
            border: `1px dashed ${C.border}`,
            borderRadius: 6,
            background: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {value ? (
            <img src={value} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
          ) : (
            <span style={{ fontFamily: mono, fontSize: 10, color: '#999' }}>—</span>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Btn small variant="ghost" color={ACC} disabled={disabled} onClick={() => ref.current?.click()}>
            {value ? 'CHANGE' : 'UPLOAD'}
          </Btn>
          {value && (
            <Btn small variant="ghost" color={C.red} disabled={disabled} onClick={() => onChange('')}>
              REMOVE
            </Btn>
          )}
        </div>
        <input
          ref={ref}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
          onChange={async e => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              onChange(await readImage(f))
            } catch (x) {
              onError(errorText(x) || 'This file cannot be read')
            }
          }}
        />
      </div>
    </Fld>
  )
}

export const DEFAULT_LABELS = new Set(docTypesOf(null).map(t => t.label))
export const PAPER_LABEL: Record<string, string> = { A4: 'A4', Letter: 'Letter', A5: 'A5', A3: 'A3', Legal: 'Legal' }

/** "Same as company default" switch shown on a part while a document type is being edited. */
export function Same({ same, onChange }: { same: boolean; onChange: (v: boolean) => void }) {
  return (
    <label
      style={{
        display: 'flex',
        gap: 6,
        alignItems: 'center',
        fontFamily: exo,
        fontSize: 12,
        color: same ? ACC : C.sec,
      }}
    >
      <input type="checkbox" checked={same} onChange={e => onChange(e.target.checked)} />
      Same as organization default
    </label>
  )
}
