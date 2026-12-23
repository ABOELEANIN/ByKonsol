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
export const numTd = { fontFamily: mono, fontSize: 12, textAlign: 'right' as const }

/** A text field inside a table of lines */
export const textCell = (v: Num | undefined, on: (s: string) => void, w = 110, ph = '', font = exo) => (
  <input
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
export const hsCell = (findHs: (text: string) => void, v: Num | undefined, on: (s: string) => void, title = '') => (
  <input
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
