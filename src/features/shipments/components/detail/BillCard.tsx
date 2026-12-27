'use client'
import { createClient } from '@/infra/supabase/client'
import { saveBill } from '../../data/load'
import type { ShipmentPlan } from '../../lib/plan'
import { EditCard } from './EditCard'
import { box, Field, grid, Shown } from './fields'

const TYPES = ['ORIGINAL', 'SEAWAY', 'EXPRESS', 'TELEX']

const SEA = ['FCL', 'LCL', 'CNS']
type Props = {
  id: string
  plan: ShipmentPlan | null
  detail: { bl_type: string | null; bl_originals: number | null } | null
  request: boolean | null
}

/** The bill of lading of a sea shipment: the work of the Logistics team, so not asked for in a shipping request */
export function BillCard({ id, plan, detail, request }: Props) {
  if (request || !detail || !plan?.mot || !SEA.includes(plan.mot)) return null
  return (
    <EditCard
      id="shipment-bill"
      title="BILL OF LADING"
      icon="shipments"
      note="Filled in by the Logistics team."
      first={{ type: detail.bl_type, originals: detail.bl_originals }}
      formOf={b => ({ type: b.type ?? '', originals: b.originals?.toString() ?? '' })}
      may={plan.may}
      view={b => (
        <div style={grid}>
          <Field label="B/L TYPE" shown>
            <Shown value={b.type ?? ''} />
          </Field>
          <Field label="B/L ORIGINALS" shown>
            <Shown value={b.originals?.toString() ?? ''} />
          </Field>
        </div>
      )}
      boxes={(form, set) => (
        <div style={grid}>
          <Field label="B/L TYPE">
            <select style={box} value={form.type} onChange={e => set('type', e.target.value)}>
              <option value="">—</option>
              {TYPES.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
          <Field label="B/L ORIGINALS">
            <input
              {...{ type: 'number', min: 0, max: 9, style: box, value: form.originals }}
              onChange={e => set('originals', e.target.value)}
            />
          </Field>
        </div>
      )}
      save={form => saveBill(createClient(), id, form)}
    />
  )
}
