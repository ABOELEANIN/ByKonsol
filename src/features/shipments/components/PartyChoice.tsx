import { C, exo, Select } from '@/shared/ui/kit'
import { Hint, Word } from '@/shared/ui/register'
import type { Party } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'
import { SeeWhy } from './LinePicker'

const WORDS = {
  PO: {
    label: 'VENDOR *',
    hint: 'One vendor per shipping request. FIN is for vendors abroad or in a zone, LIN for vendors on the mainland.',
    none: 'No material of an approved purchase order is free.',
  },
  SO: {
    label: 'CUSTOMER *',
    hint: 'One customer per shipping request. FOU is for customers abroad or in a zone, LOU for customers on the mainland.',
    none: 'No finished goods of an approved sales order are free.',
  },
}

/** The same choice for a vendor or customer: whose orders it is about */
const ISSUED = {
  PO: {
    label: 'PURCHASE ORDERS OF *',
    hint: 'You see only the purchase orders issued to your organization. One organization per shipping request.',
    none: 'No goods of an approved purchase order issued to your organization are free.',
  },
  SO: {
    label: 'SALES ORDERS OF *',
    hint: 'You see only the sales orders issued to your organization. One organization per shipping request.',
    none: 'No goods of an approved sales order issued to your organization are free.',
  },
}

export const NobodyMay = () => (
  <div role="status" style={{ fontFamily: exo, fontSize: 14, color: C.sec }}>
    Purchasing creates the FIN and LIN shipping requests, Sales creates the FOU and LOU shipping requests. Ask one of
    them or your Logistics Manager.
  </div>
)

export const NothingIssued = () => (
  <div role="status" style={{ fontFamily: exo, fontSize: 14, color: C.sec }}>
    There is no approved order issued to your organization that you can ask to ship.
  </div>
)

type Props = {
  kind: OrderKind
  parties: Party[]
  chosen: string
  issued?: boolean
  set: (id: string) => void
}
/** The one vendor or customer of the shipment: those with approved goods that are still free */
export function PartyChoice({ kind, parties, chosen, issued = false, set }: Props) {
  const words = (issued ? ISSUED : WORDS)[kind]
  return (
    <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, display: 'grid', gap: 6 }}>
      <label style={{ display: 'grid', gap: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}>{words.label}</span>
        <Select
          value={chosen}
          onChange={set}
          aria-label={words.label}
          placeholder="— select —"
          options={parties.map(p => ({ value: p.id, label: p.name || '—' }))}
        />
      </label>
      <Hint>{words.hint}</Hint>
      {!parties.length && (
        <div style={{ color: C.amber }}>
          <Word>{words.none}</Word> {!issued && <SeeWhy kind={kind} />}
        </div>
      )}
    </div>
  )
}
