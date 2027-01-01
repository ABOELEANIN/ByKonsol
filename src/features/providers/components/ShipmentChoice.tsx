'use client'
import { Field, Select } from '@/shared/ui/kit'
import { grid, Hint } from '@/shared/ui/register'
import { shipmentsOf, type Billable } from '../lib/invoice'

type Props = { jobs: Billable[]; value: string; set: (shipment: string) => void }
/** The one shipment of an invoice or a claim request (docs/adr/0118); behind each, the invoices that it has already */
export function ShipmentChoice({ jobs, value, set }: Props) {
  return (
    <div style={{ ...grid, alignItems: 'end' }}>
      <Field label="SHIPMENT" required>
        <Select
          value={value}
          onChange={set}
          placeholder="Choose…"
          options={shipmentsOf(jobs).map(s => ({
            value: s.id,
            label: s.invoiced ? `${s.ref} · (${s.invoiced})` : s.ref,
          }))}
        />
      </Field>
      <Hint>Each one is for a single shipment. The same shipment can have several.</Hint>
    </div>
  )
}
