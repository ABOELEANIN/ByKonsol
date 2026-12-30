'use client'
import { useEffect, useState, type ReactNode } from 'react'
import { Badge, C, Input, Td } from '@/shared/ui/kit'
import { nowrap, num, Value, Word } from '@/shared/ui/register'
import { momentText } from '@/shared/lib/when'
import { money } from '../lib/provider'

/** A word that is translated, in the colour of its meaning */
export const Said = ({ of: [word, color] }: { of: [word: string, color: string] }) => (
  <Badge color={color}>
    <Word>{word}</Word>
  </Badge>
)

/** A saved moment in the reader's own time and language: the server knows neither, so it comes once the page is open */
export function Moment({ at }: { at: string | null | undefined }) {
  const [said, setSaid] = useState('')
  useEffect(() => {
    const lang = document.documentElement.lang || 'en'
    setSaid(at ? momentText(at, lang, { dateStyle: 'medium', timeStyle: 'short' }) : '—')
  }, [at])
  return <Value>{said}</Value>
}

/** A cell with a name, a number or a day: never translated */
export const Data = ({ children, color }: { children: ReactNode; color?: string }) => (
  <Td style={{ ...nowrap, color }}>
    <Value>{children || '—'}</Value>
  </Td>
)
export const Money = ({ of, currency, color }: { of: number; currency: string; color?: string }) => (
  <Td style={{ ...num, color }}>
    <Value>{money(of, currency)}</Value>
  </Td>
)

/** A box for one day, a moment, a number or a text, controlled by its text */
type BoxProps = { value: string; set: (v: string) => void; type?: string; max?: number; name?: string; hint?: string }
export const Box = ({ value, set, type = 'text', max = 200, name, hint }: BoxProps) => (
  <Input
    aria-label={name}
    type={type}
    value={value}
    maxLength={type === 'text' ? max : undefined}
    inputMode={type === 'number' ? 'decimal' : undefined}
    step={type === 'number' ? 'any' : undefined}
    min={type === 'number' ? 0 : undefined}
    placeholder={hint}
    onChange={e => set(e.target.value)}
  />
)

/** A name with its value under it */
export const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div style={{ minWidth: 0 }}>
    <div style={{ color: C.faint, fontSize: 11, marginBottom: 3 }}>
      <Word>{name}</Word>
    </div>
    <div style={{ color: C.text, fontSize: 13, overflowWrap: 'anywhere' }}>{children}</div>
  </div>
)
export const pad = { padding: '14px 16px' }
