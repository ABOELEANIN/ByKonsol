import { asButton } from '../../lib/asButton'
import { CAT, catOf, DIR_LABEL, mono, type Ship, numberOf } from '../../lib/mapLib'
import { statusOf } from '../../lib/shipCard'

type Props = { now: number; isAdmin: boolean; onShip: (s: Ship) => void }

/** The shipments on a carrier or at a place */
export function ShipList({ ships, ...rest }: Props & { ships: Ship[] }) {
  return (
    <div>
      <div
        style={{
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: '0.06em',
          color: 'var(--byk-text)',
          margin: '2px 0 6px',
        }}
      >
        <span translate="no">{ships.length}</span> SHIPMENTS ON BOARD OR HERE
      </div>
      {ships.map(s => (
        <ShipRow key={s.id} s={s} {...rest} />
      ))}
    </div>
  )
}

/** What keeps a shipment at customs, or nothing */
function troubleOf({ cx }: Ship) {
  if (cx?.hold) return 'Customs hold'
  return cx?.docs?.some(d => d.state === 'MISSING') ? 'Documents missing' : ''
}

function ShipRow({ s, now, isAdmin, onShip }: Props & { s: Ship }) {
  const st = statusOf(s)
  const cat = CAT[catOf(s, now)]
  const trouble = troubleOf(s)
  return (
    <div
      {...asButton(() => onShip(s))}
      className="byk-mm-row"
      style={{
        padding: '8px 8px',
        border: '1px solid var(--byk-border)',
        borderRadius: 7,
        marginBottom: 6,
        cursor: 'pointer',
      }}
    >
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <span translate="no" style={{ fontWeight: 700, fontSize: 13, color: 'var(--byk-text)' }}>
          {numberOf(s)}
        </span>
        <span style={{ fontSize: 10, color: 'var(--byk-sub)' }}>{DIR_LABEL[s.direction]}</span>
        <span style={{ flex: 1 }} />
        <span title={cat.label} style={{ width: 8, height: 8, borderRadius: '50%', background: cat.color }} />
        <span style={{ fontSize: 11, color: st.color, fontWeight: 600 }}>{st.label}</span>
      </div>
      {s.acid && (
        <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)' }}>
          ACID <span translate="no">{s.acid}</span>
        </div>
      )}
      {s.ucr && (
        <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)' }}>
          UCRD <span translate="no">{s.ucr}</span>
        </div>
      )}
      {trouble && <div style={{ fontSize: 11, color: '#EF4444', fontWeight: 600 }}>{trouble}</div>}
      <div translate="no" style={{ fontSize: 12, color: 'var(--byk-sub)' }}>
        {s.goods}
        {isAdmin && s.company ? ` · ${s.company}` : ''}
      </div>
    </div>
  )
}
