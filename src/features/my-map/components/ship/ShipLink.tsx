import { font, type Ship } from '../../lib/mapLib'

/** Opens the process of the shipment */
export const ShipLink = ({ s }: { s: Ship }) => (
  <a
    href={s.shipment_id ? `/shipments/${s.shipment_id}` : '/shipments'}
    style={{
      marginTop: 14,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      padding: '8px 12px',
      borderRadius: 8,
      textDecoration: 'none',
      background: s.shipment_id ? '#0EA5E9' : 'transparent',
      color: s.shipment_id ? '#fff' : 'var(--byk-sub)',
      border: s.shipment_id ? 'none' : '1px solid var(--byk-border)',
      fontFamily: font,
      fontSize: 12,
      fontWeight: 700,
    }}
    title={s.shipment_id ? undefined : 'Sample shipments have no process steps yet'}
  >
    <span>{s.shipment_id ? 'Open its process step' : 'Open shipments'}</span>
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ transform: 'scaleX(var(--byk-flip, 1))' }}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  </a>
)
