import { incotermLabel, incotermWarning } from '@/shared/lib/incoterms'
import { isOwn, partsOf, whoOf, type ShipmentServices } from '../../lib/services'
import { Field, grid, Shown } from './fields'
import { font } from './look'

/** The Incoterm of the orders: who arranges and pays each part of the way */
export function Terms({ of }: { of: ShipmentServices }) {
  const { incoterm, inbound } = of
  const warning = incotermWarning(incoterm?.code ?? '', of.mot ?? '')
  if (!incoterm)
    return (
      <div role="status" style={{ fontFamily: font, fontSize: 13, color: '#F97316', marginBottom: 16 }}>
        This shipment has no Incoterm: agree with the other side who arranges the transport.
      </div>
    )
  return (
    <div style={{ borderBottom: '1px solid var(--byk-border)', paddingBottom: 16, marginBottom: 16 }}>
      <div className="byk-kpi" style={grid}>
        <Field shown label="INCOTERM">
          <Shown words value={incotermLabel(incoterm.code, incoterm.name || undefined)} />
        </Field>
        {partsOf(incoterm, of.module === 'FIN' || of.module === 'FOU').map(([part, who]) => (
          <Field key={part} shown label={part}>
            <span
              style={{ fontFamily: font, fontSize: 14, fontWeight: isOwn(who, inbound) ? 700 : 400 }}
              title={isOwn(who, inbound) ? 'Your organization arranges this' : undefined}
            >
              {whoOf(who) || '—'}
              {isOwn(who, inbound) && ' ●'}
            </span>
          </Field>
        ))}
      </div>
      <div style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', marginTop: 10 }}>
        <span aria-hidden>●</span> <span>Your organization arranges this</span>
      </div>
      {warning && (
        <div role="status" style={{ fontFamily: font, fontSize: 13, color: '#F97316', marginTop: 12 }}>
          {warning}
        </div>
      )}
    </div>
  )
}
