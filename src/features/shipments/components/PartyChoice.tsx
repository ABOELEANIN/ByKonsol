import Link from 'next/link'
import { C, exo, Select } from '@/shared/ui/kit'
import { Hint, Word } from '@/shared/ui/register'
import type { Party } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'

const WORDS = {
  PO: {
    label: 'VENDOR *',
    hint: 'One vendor per shipping request. Purchasing creates the FIN and LIN shipping requests.',
    none: 'No material of an approved purchase order is free.',
  },
  SO: {
    label: 'CUSTOMER *',
    hint: 'One customer per shipping request. Sales creates the FOU and LOU shipping requests.',
    none: 'No finished goods of an approved sales order are free.',
  },
}

export const NobodyMay = () => (
  <div role="status" style={{ fontFamily: exo, fontSize: 14, color: C.sec }}>
    Purchasing creates the FIN and LIN shipping requests, Sales creates the FOU and LOU shipping requests. Ask one of
    them or your Logistics Manager.
  </div>
)

type Props = { kind: OrderKind; parties: Party[]; chosen: string; set: (id: string) => void }
/** The one vendor or customer of the shipment: those with approved goods that are still free */
export function PartyChoice({ kind, parties, chosen, set }: Props) {
  const words = WORDS[kind]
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
          <Word>{words.none}</Word>{' '}
          <Link href="/orders/approved" style={{ color: C.blue, textDecoration: 'underline' }}>
            See why on APPROVED ORDERS
          </Link>
        </div>
      )}
    </div>
  )
}
