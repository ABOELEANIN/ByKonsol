import { kindsOf } from '../../lib/portKinds'
import type { W3Port } from '../../lib/w3-types'
import type { MyMap } from '../useMyMap'

/** The colours of the ports a country has */
export const PortKinds = ({ ports }: { ports: W3Port[] }) =>
  kindsOf(ports).map(({ kind, color, name }) => (
    <span key={kind} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <span
        style={{
          width: 10,
          height: 10,
          borderRadius: '50%',
          background: color,
          border: '1.5px solid #fff',
          boxShadow: '0 0 0 1px ' + (color === '#FFFFFF' ? '#64748B' : color),
        }}
      />
      {name}
    </span>
  ))

export function PortLegend({ ports, listOpen }: { ports: W3Port[]; listOpen: MyMap['listOpen'] }) {
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 999,
        bottom: 24,
        insetInlineStart: listOpen ? 312 : 56,
        display: 'flex',
        flexWrap: 'wrap',
        gap: '4px 10px',
        maxWidth: 420,
        background: 'rgba(255,255,255,.9)',
        color: '#334155',
        borderRadius: 8,
        padding: '6px 10px',
        fontSize: 11,
        fontWeight: 600,
        boxShadow: '0 2px 8px rgba(0,0,0,.15)',
        pointerEvents: 'none',
      }}
    >
      <PortKinds ports={ports} />
    </div>
  )
}
