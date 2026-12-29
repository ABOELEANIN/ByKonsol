import { CX_STEP, DOC_LABEL, type Ship } from '../../lib/mapLib'
import { Caption, Row } from './parts'
import { ShipDuties } from './ShipDuties'

type Customs = NonNullable<Ship['cx']>

const DOC_ICON: Record<string, { c: string; i: string }> = {
  OK: { c: '#22C55E', i: 'M5 12.5l4.5 4.5L19 7.5' },
  MISSING: { c: '#EF4444', i: 'M7 7l10 10M17 7L7 17' },
  PENDING: { c: '#94A3B8', i: 'M12 7v5l3 2' },
}

/** Customs steps, documents and duties */
export function ShipCustoms({ s }: { s: Ship }) {
  const cx = s.cx
  if (!cx)
    return (
      <div style={{ fontSize: 12, color: 'var(--byk-sub)', padding: '6px 0' }}>
        No customs data for this shipment yet.
      </div>
    )
  return (
    <div>
      {cx.hold && <Hold />}
      {s.acid && <Row k="ACID" v={s.acid} monoV />}
      {s.ucr && <Row k="UCRD" v={s.ucr} monoV />}
      <Row k="Customs office" v={s.customs} />
      <Steps cx={cx} />
      <div style={{ marginBottom: 4 }}>
        <Caption>DOCUMENTS</Caption>
      </div>
      {cx.docs.map(d => (
        <Doc key={d.code} d={d} />
      ))}
      {s.direction === 'IMPORT' && <ShipDuties cx={cx} />}
    </div>
  )
}

const Hold = () => (
  <div
    style={{
      display: 'flex',
      gap: 8,
      alignItems: 'flex-start',
      padding: '8px 10px',
      borderRadius: 8,
      background: 'rgba(239,68,68,.12)',
      border: '1px solid rgba(239,68,68,.5)',
      marginBottom: 10,
    }}
  >
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#EF4444"
      strokeWidth={2.4}
      strokeLinecap="round"
      style={{ flexShrink: 0, marginTop: 1 }}
    >
      <path d="M12 3l10 18H2zM12 10v5M12 18h.01" />
    </svg>
    <div style={{ fontSize: 12, color: 'var(--byk-text)' }}>
      <b>Customs hold</b>
      <div style={{ color: 'var(--byk-sub)' }}>
        Documents are missing. Customs will not release the goods until they are uploaded.
      </div>
    </div>
  </div>
)

const Steps = ({ cx }: { cx: Customs }) => (
  <>
    <div style={{ display: 'flex', gap: 3, margin: '10px 0 4px' }}>
      {cx.steps.map((k, i) => (
        <div
          key={k}
          title={CX_STEP[k] || k}
          style={{
            flex: 1,
            height: 6,
            borderRadius: 3,
            background:
              i < cx.step ? '#22C55E' : i === cx.step ? (cx.hold ? '#EF4444' : '#F59E0B') : 'var(--byk-border)',
          }}
        />
      ))}
    </div>
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        fontSize: 10,
        color: 'var(--byk-sub)',
        marginBottom: 12,
        gap: 4,
      }}
    >
      {cx.steps.map((k, i) => (
        <span
          key={k}
          style={{
            flex: 1,
            textAlign: 'center',
            fontWeight: i === cx.step ? 800 : 400,
            color: i === cx.step ? 'var(--byk-text)' : undefined,
          }}
        >
          {CX_STEP[k] || k}
        </span>
      ))}
    </div>
  </>
)

function Doc({ d }: { d: Customs['docs'][number] }) {
  const ic = DOC_ICON[d.state] || DOC_ICON.PENDING
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 0',
        borderBottom: '1px dashed var(--byk-border)',
        fontSize: 12,
      }}
    >
      <span
        style={{
          width: 18,
          height: 18,
          borderRadius: '50%',
          background: ic.c + '22',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke={ic.c}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {d.state === 'PENDING' ? <circle cx="12" cy="12" r="8" strokeWidth={2.4} /> : null}
          <path d={ic.i} />
        </svg>
      </span>
      <span style={{ flex: 1, color: 'var(--byk-text)' }}>{DOC_LABEL[d.code] || d.code}</span>
      <span style={{ fontSize: 11, fontWeight: 700, color: ic.c }}>
        {d.state === 'OK' ? 'Received' : d.state === 'MISSING' ? 'Missing' : 'Pending'}
      </span>
    </div>
  )
}
