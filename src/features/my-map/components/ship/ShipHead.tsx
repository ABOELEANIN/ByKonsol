import { CAT, catOf, fmtDate, fmtSpan, nextStep, type Ship } from '../../lib/mapLib'
import { hasArrived, statusOf } from '../../lib/shipCard'

type Props = { s: Ship; now: number }

/** Status, state and whether it is a sample */
export function ShipMarks({ s, now }: Props) {
  const st = statusOf(s)
  const cat = CAT[catOf(s, now)]
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
      <span
        style={{
          padding: '3px 9px',
          borderRadius: 999,
          background: st.color + '26',
          color: st.color,
          fontSize: 12,
          fontWeight: 700,
        }}
      >
        {st.label}
      </span>
      {st.below && <span style={{ fontSize: 11, color: 'var(--byk-sub)' }}>{st.below}</span>}
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          padding: '3px 9px',
          borderRadius: 999,
          border: `1px solid ${cat.color}`,
          color: cat.color,
          fontSize: 11,
          fontWeight: 700,
        }}
      >
        <span style={{ width: 7, height: 7, borderRadius: '50%', background: cat.color }} />
        {cat.label}
      </span>
      {s.is_sample && (
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: '#F59E0B',
            border: '1px solid #F59E0B',
            borderRadius: 3,
            padding: '0 5px',
          }}
        >
          SAMPLE
        </span>
      )}
    </div>
  )
}

/** When it arrives and what has to be done next */
export function ShipDates({ s, now }: Props) {
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', gap: 8, marginBottom: 12 }}>
      <div
        style={{
          flex: 1,
          minWidth: 0,
          background: 'var(--byk-bg)',
          border: '1px solid var(--byk-border)',
          borderRadius: 8,
          padding: '8px 10px',
        }}
      >
        <div style={{ fontSize: 10, color: 'var(--byk-sub)', letterSpacing: '0.06em' }}>ETA</div>
        <div translate="no" style={{ fontSize: 14, fontWeight: 800, color: 'var(--byk-text)' }}>
          {fmtDate(s.eta)}
        </div>
        <Countdown s={s} now={now} />
      </div>
      <div
        style={{
          flex: 1.3,
          minWidth: 0,
          background: 'var(--byk-bg)',
          border: '1px solid var(--byk-border)',
          borderRadius: 8,
          padding: '8px 10px',
        }}
      >
        <div style={{ fontSize: 10, color: 'var(--byk-sub)', letterSpacing: '0.06em' }}>NEXT STEP</div>
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: s.cx?.hold ? '#EF4444' : 'var(--byk-text)',
            lineHeight: 1.3,
            marginTop: 2,
          }}
        >
          {nextStep(s)}
        </div>
      </div>
    </div>
  )
}

function Countdown({ s, now }: Props) {
  const eta = s.eta ? Date.parse(s.eta) : NaN
  if (isNaN(eta)) return null
  const arrived = hasArrived(s)
  return (
    <div
      style={{
        fontSize: 11,
        fontWeight: 700,
        color: arrived ? '#22C55E' : eta < now ? '#EF4444' : '#0EA5E9',
        marginTop: 1,
      }}
    >
      {arrived ? (
        <span>Arrived</span>
      ) : eta < now ? (
        <>
          <span>Late by</span> <span translate="no">{fmtSpan(now - eta)}</span>
        </>
      ) : (
        <>
          <span>Arrives in</span> <span translate="no">{fmtSpan(eta - now)}</span>
        </>
      )}
    </div>
  )
}
