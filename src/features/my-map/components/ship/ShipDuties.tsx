import { fmtNum, type Ship } from '../../lib/mapLib'
import { Caption } from './parts'

export const ShipDuties = ({ cx }: { cx: NonNullable<Ship['cx']> }) => (
  <div
    style={{
      marginTop: 12,
      padding: 10,
      borderRadius: 8,
      background: 'var(--byk-bg)',
      border: '1px solid var(--byk-border)',
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
      <Caption>DUTIES AND TAXES</Caption>
      <span style={{ flex: 1 }} />
      <span style={{ fontSize: 11, fontWeight: 700, color: cx.paid ? '#22C55E' : '#F59E0B' }}>
        {cx.paid ? 'Paid' : 'Not paid yet'}
      </span>
    </div>
    <div style={{ display: 'flex', fontSize: 12, padding: '2px 0' }}>
      <span style={{ flex: 1, color: 'var(--byk-sub)' }}>Customs duty</span>
      <span translate="no" style={{ color: 'var(--byk-text)' }}>
        {fmtNum(cx.duty_rate)}% · {fmtNum(cx.duty)} {cx.currency}
      </span>
    </div>
    <div style={{ display: 'flex', fontSize: 12, padding: '2px 0' }}>
      <span style={{ flex: 1, color: 'var(--byk-sub)' }}>VAT 14%</span>
      <span translate="no" style={{ color: 'var(--byk-text)' }}>
        {fmtNum(cx.vat)} {cx.currency}
      </span>
    </div>
    <div
      style={{
        display: 'flex',
        fontSize: 13,
        padding: '4px 0 0',
        borderTop: '1px solid var(--byk-border)',
        marginTop: 4,
      }}
    >
      <b style={{ flex: 1, color: 'var(--byk-text)' }}>Total</b>
      <b translate="no" style={{ color: 'var(--byk-text)' }}>
        {fmtNum(cx.total)} {cx.currency}
      </b>
    </div>
    {cx.sample && (
      <div style={{ fontSize: 10, color: 'var(--byk-sub)', marginTop: 4 }}>
        Estimate from the HS code and the goods value.
      </div>
    )}
  </div>
)
