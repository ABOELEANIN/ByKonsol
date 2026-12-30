'use client'
import { useEffect, useState } from 'react'
import { dayText, isDay, momentText } from '@/shared/lib/when'
import { font } from './look'

export const box: React.CSSProperties = {
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  padding: '10px 12px',
  color: 'var(--byk-text)',
  fontFamily: font,
  fontSize: 14,
  width: '100%',
  boxSizing: 'border-box',
}
export const grid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
  gap: '14px 20px',
}
/** Rows with fewer and wider boxes, for texts that have to stand in full: at least `min` pixels, or the whole width of a phone */
export const wide = (min: number): React.CSSProperties => ({
  ...{ ...grid, gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}px), 1fr))` },
  ...{ alignItems: 'start', marginBottom: 18 },
})

export function Field({ label, children, shown }: { label: string; children: React.ReactNode; shown?: boolean }) {
  const Tag = shown ? 'div' : 'label'
  return (
    <Tag style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
      <span style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}>{label}</span>
      {children}
    </Tag>
  )
}
export function Shown({ value, words }: { value: string; words?: boolean }) {
  return (
    <span translate={words ? undefined : 'no'} style={{ fontFamily: font, fontSize: 14, color: 'var(--byk-text)' }}>
      {value || '—'}
    </span>
  )
}
const when = (at: string | null) =>
  !at
    ? ''
    : isDay(at)
      ? dayText(at, document.documentElement.lang || 'en', { dateStyle: 'medium' })
      : momentText(at, document.documentElement.lang || 'en', { dateStyle: 'medium', timeStyle: 'short' })

/** A saved moment in the reader's own time and language: the server knows neither, so it comes once the page is open. */
export function Moment({ at }: { at: string | null }) {
  const [here, setHere] = useState(false)
  useEffect(() => setHere(true), [])
  return <Shown value={here ? when(at) : ''} />
}

/** A day without an hour (2026-12-31), the same day for every reader, in the reader's language */
export function Day({ at }: { at: string }) {
  const [here, setHere] = useState(false)
  useEffect(() => setHere(true), [])
  const lang = here ? document.documentElement.lang || 'en' : ''
  return <Shown value={at && lang ? dayText(at, lang, { dateStyle: 'medium' }) : ''} />
}

/** When something is expected: a day for the loading, which has no hour, and a moment for the arrival */
export const Expected = ({ kind, at }: { kind: 'LOAD' | 'UNLOAD'; at: string | null }) =>
  kind === 'LOAD' ? <Day at={at?.slice(0, 10) ?? ''} /> : <Moment at={at} />
