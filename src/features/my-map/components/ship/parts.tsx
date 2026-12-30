import type { ReactNode } from 'react'
import { font, KIND_LABEL, mono, tripOf, type Ship } from '../../lib/mapLib'

/** One named value; nothing when it is empty */
/** `words`: the value is a text of the app, which is translated; else it is data, which is not */
export function Row({ k, v, monoV, words }: { k: string; v: ReactNode; monoV?: boolean; words?: boolean }) {
  if (v == null || v === '' || v === '—') return null
  return (
    <div
      style={{ display: 'flex', gap: 10, padding: '4px 0', borderBottom: '1px dashed var(--byk-border)', fontSize: 12 }}
    >
      <span style={{ width: 118, flexShrink: 0, color: 'var(--byk-sub)' }}>{k}</span>
      <span
        translate={words ? undefined : 'no'}
        style={{ color: 'var(--byk-text)', fontFamily: monoV ? mono : font, wordBreak: 'break-word', minWidth: 0 }}
      >
        {v}
      </span>
    </div>
  )
}

/** The ship, flight or truck, which opens it on the map */
export function CarrierLink({
  s,
  size,
  onCarrier,
  children,
}: {
  s: Ship
  size: number
  onCarrier: (key: string) => void
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={() => s.carrier_key && onCarrier(s.carrier_key)}
      style={{
        background: 'none',
        border: 'none',
        padding: 0,
        color: '#129AF1',
        cursor: 'pointer',
        fontFamily: font,
        fontSize: size,
        textAlign: 'start',
      }}
    >
      {children}
      <span translate="no">
        {s.carrier_name}
        {s.voyage ? ` · ${tripOf(s)}` : ''}
      </span>
    </button>
  )
}

export const carrierWord = (s: Ship) => (s.carrier_kind ? KIND_LABEL[s.carrier_kind] : 'Carrier')

/** Small heading in capitals */
export const Caption = ({ children }: { children: ReactNode }) => (
  <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--byk-text)' }}>{children}</span>
)
