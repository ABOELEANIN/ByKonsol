import { fmtDate, fmtNum, font, type Carrier } from '../../lib/mapLib'
import { ICON } from '../../lib/map-helpers'
import { carrierState } from '../../lib/shipCard'

type Props = { c: Carrier; moving: boolean }

/** The ship, flight or truck: where it is and how far */
export function CarrierBox({
  c,
  moving,
  color,
  onCarrier,
}: Props & { color: string; onCarrier: (key: string) => void }) {
  return (
    <div
      style={{
        marginBottom: 12,
        padding: 10,
        borderRadius: 8,
        background: color + '14',
        border: `1px solid ${color}44`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill={c.kind === 'FLIGHT' ? color : 'none'}
          stroke={color}
          strokeWidth={c.kind === 'FLIGHT' ? 0.6 : 2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={ICON[c.kind]} />
        </svg>
        <button
          type="button"
          onClick={() => onCarrier(c.key)}
          translate="no"
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            color: 'var(--byk-text)',
            fontWeight: 700,
            fontSize: 14,
            cursor: 'pointer',
            fontFamily: font,
          }}
        >
          {c.name}
        </button>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: moving ? '#22C55E' : 'var(--byk-sub)', fontWeight: 600 }}>
          {carrierState(c, moving)}
        </span>
      </div>
      <div translate="no" style={{ fontSize: 13, color: 'var(--byk-text)', marginTop: 6 }}>
        {c.from || c.from_code} → {c.to || c.to_code}
      </div>
      {c.progress != null && moving && (
        <div
          style={{
            marginTop: 6,
            height: 6,
            borderRadius: 3,
            background: 'var(--byk-border)',
            overflow: 'hidden',
          }}
        >
          <div style={{ width: `${Math.round(c.progress * 100)}%`, height: '100%', background: color }} />
        </div>
      )}
      <Figures c={c} moving={moving} />
      <div style={{ fontSize: 11, color: 'var(--byk-sub)', marginTop: 4 }}>
        Position{' '}
        <span translate="no">
          {c.lat.toFixed(3)}, {c.lon.toFixed(3)} · {fmtDate(c.position_at)}
        </span>
      </div>
    </div>
  )
}

const Figures = ({ c, moving }: Props) => (
  <div
    style={{
      display: 'flex',
      gap: 12,
      flexWrap: 'wrap',
      marginTop: 6,
      fontSize: 12,
      color: 'var(--byk-sub)',
    }}
  >
    {c.progress != null && moving && (
      <span>
        <span translate="no">{Math.round(c.progress * 100)}%</span> done
      </span>
    )}
    {c.speed_kmh != null && moving && (
      <span>
        Speed{' '}
        <span translate="no">
          {c.kind === 'VESSEL' ? `${fmtNum(c.speed_kmh / 1.852, 1)} kn` : `${fmtNum(c.speed_kmh)} km/h`}
        </span>
      </span>
    )}
    {c.altitude_m != null && c.altitude_m > 0 && (
      <span>
        Altitude <span translate="no">{fmtNum(c.altitude_m)} m</span>
      </span>
    )}
    {c.heading != null && moving && (
      <span>
        Heading <span translate="no">{fmtNum(c.heading)}°</span>
      </span>
    )}
    <span>
      ETA <span translate="no">{fmtDate(c.eta)}</span>
    </span>
  </div>
)
