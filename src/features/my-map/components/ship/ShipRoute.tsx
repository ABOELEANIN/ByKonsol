import { mono, type Ship } from '../../lib/mapLib'
import { statusOf } from '../../lib/shipCard'

/** From where to where, with the part of the journey that is done (0 to 1) */
export function ShipRoute({ s, done: pct }: { s: Ship; done: number }) {
  const st = statusOf(s)
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 6 }}>
        <b translate="no" style={{ color: 'var(--byk-text)', fontFamily: mono }}>
          {s.origin_code || '—'}
        </b>
        <div style={{ flex: 1, position: 'relative', height: 6, borderRadius: 3, background: 'var(--byk-border)' }}>
          <div
            style={{
              position: 'absolute',
              insetInlineStart: 0,
              top: 0,
              bottom: 0,
              width: `${Math.round(pct * 100)}%`,
              borderRadius: 3,
              background: `linear-gradient(90deg, ${st.color}88, ${st.color})`,
              transition: 'width .6s ease',
            }}
          />
          <span
            style={{
              position: 'absolute',
              top: '50%',
              insetInlineStart: `calc(${Math.round(pct * 100)}% - 7px)`,
              width: 14,
              height: 14,
              marginTop: -7,
              borderRadius: '50%',
              background: '#fff',
              border: `3px solid ${st.color}`,
              boxShadow: '0 1px 4px rgba(0,0,0,.3)',
              transition: 'inset-inline-start .6s ease',
            }}
          />
        </div>
        <b translate="no" style={{ color: 'var(--byk-text)', fontFamily: mono }}>
          {s.dest_code || '—'}
        </b>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11, color: 'var(--byk-sub)' }}>
        <span translate="no" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {s.origin}
        </span>
        <span
          translate="no"
          style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'end' }}
        >
          {s.dest}
        </span>
      </div>
    </div>
  )
}
