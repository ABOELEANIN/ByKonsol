'use client'

import { C, mono, exo } from '@/shared/ui/kit'
import type { Num } from '../lib/customs'

/** The look of a small choice inside a table of lines */
export const selStyle = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '5px 6px',
  fontFamily: exo,
  fontSize: 12,
}
export const numTd = { fontFamily: mono, fontSize: 12, textAlign: 'end' as const }

/** A text field inside a table of lines; `name` says to a screen reader what it is, the same as the head of the column */
export const textCell = (v: Num | undefined, on: (s: string) => void, w = 110, ph = '', font = exo, name = '') => (
  <input
    aria-label={name || undefined}
    value={v ?? ''}
    placeholder={ph}
    onChange={e => on(e.target.value)}
    style={{
      width: w,
      background: C.bg,
      color: C.text,
      border: `1px solid ${C.border}`,
      borderRadius: 6,
      padding: '5px 8px',
      fontFamily: font,
      fontSize: 12,
    }}
  />
)
/** An HS code inside a table of lines; findHs fills the list of suggestions */
export const hsCell = (
  findHs: (text: string) => void,
  v: Num | undefined,
  on: (s: string) => void,
  title = '',
  name = '',
) => (
  <input
    aria-label={name || undefined}
    list="byk-cst-hs"
    value={v ?? ''}
    title={title}
    onChange={e => {
      on(e.target.value.replace(/[^0-9]/g, ''))
      findHs(e.target.value)
    }}
    style={{
      width: 110,
      background: C.bg,
      color: C.text,
      border: `1px solid ${C.border}`,
      borderRadius: 6,
      padding: '5px 8px',
      fontFamily: mono,
      fontSize: 12,
    }}
  />
)
