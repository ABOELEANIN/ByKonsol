import type { CSSProperties } from 'react'
import { font } from '../../lib/mapLib'
import { STATUS_ORDER } from '../../lib/map-helpers'
import { isUsed, statusLook } from '../../lib/statuses'
import type { MyMap } from '../useMyMap'

export const chip = (active: boolean, color: string): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '4px 10px',
  borderRadius: 999,
  cursor: 'pointer',
  fontFamily: font,
  fontSize: 12,
  letterSpacing: '0.02em',
  border: `1px solid ${active ? color : 'var(--byk-border)'}`,
  background: active ? color + '22' : 'var(--byk-surface)',
  color: active ? color : 'var(--byk-sub)',
  whiteSpace: 'nowrap',
})

/** One button for each status, with its count; one that is switched off only while a shipment still has it */
export function StatusChips({ m }: { m: MyMap }) {
  const { status, setStatus, counts } = m
  return STATUS_ORDER.filter(k => isUsed(k) || counts[k]).map(k => (
    <button
      key={k}
      type="button"
      onClick={() => setStatus(status === k ? '' : k)}
      style={{ ...chip(status === k, statusLook(k).color), flexShrink: 0 }}
    >
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: statusLook(k).color }} />
      {statusLook(k).label}
      <b style={{ color: 'var(--byk-text)', fontWeight: 700 }} translate="no">
        {counts[k] || 0}
      </b>
    </button>
  ))
}
