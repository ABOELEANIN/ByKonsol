'use client'
// The boxes of STEP 4 that stand once for a shipment, or once for each shipper or consignee: ACID numbers, bills, loading dates.
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn } from '@/shared/ui/kit'
import { saveAcids } from '../../data/shipments'
import { BILL_TYPES, billsFor, LEVELS, type BillForm } from '../../lib/bills'
import { dayOf, type Acid, type Journey, type Papers } from '../../lib/journey'
import { useChange } from './bookingPapers'
import { box, Day, Field, grid, Shown, wide } from './fields'
import { head, Tick } from './Tick'
import { Part, Wrong } from './journeyParts'

const keyOf = (a: Acid) => a.party ?? ''
type AcidProps = { id: string; acids: Acid[]; may: boolean; onDone: (now: Journey) => void }
/** The ACID number of the shipment, one for each shipper: without it no booking is requested */
export function Acids({ id, acids, may, onDone }: AcidProps) {
  const [form, setForm] = useState(() => Object.fromEntries(acids.map(a => [keyOf(a), a.no ?? ''])))
  const [open, setOpen] = useState(acids.some(a => !a.no))
  const c = useChange<Journey>(now => {
    setOpen(false)
    onDone(now)
  })
  const boxes = may && open
  const filled = acids.map(a => form[keyOf(a)].trim()).filter(Boolean)
  const right = filled.length > 0 && filled.every(no => /^\d{19}$/.test(no))
  return (
    <Part title="ACID NUMBER, BEFORE THE BOOKING">
      <div className="byk-kpi" style={wide(280)}>
        {acids.map(a => (
          <Field key={keyOf(a)} shown={!boxes} label={a.name && acids.length > 1 ? a.name : 'ACID NUMBER'}>
            {boxes ? (
              <input
                {...{ inputMode: 'numeric', maxLength: 30, style: box, placeholder: '0000000000000000000' }}
                value={form[keyOf(a)]}
                onChange={e => setForm(f => ({ ...f, [keyOf(a)]: e.target.value.replace(/\s/g, '') }))}
              />
            ) : (
              <Shown value={a.no ?? ''} />
            )}
          </Field>
        ))}
      </div>
      <Wrong text={c.why} />
      {boxes && (
        <Btn
          small
          disabled={!right || c.busy}
          onClick={() => c.run(saveAcids(createClient(), { p_shipment: id, p: form }))}
        >
          SAVE THE ACID NUMBER
        </Btn>
      )}
      {may && !open && (
        <Btn small variant="ghost" onClick={() => setOpen(true)}>
          CHANGE THE ACID NUMBER
        </Btn>
      )}
    </Part>
  )
}

const COUNTS = [
  ['originals', 'NUMBER OF ORIGINALS', 9],
  ['copies', 'NUMBER OF COPIES', 20],
] as const
type BillProps = { kind: 'BL' | 'AWB'; b: BillForm; name?: string; set: (more: Partial<BillForm>) => void }
function BillBoxes({ kind, b, name, set }: BillProps) {
  return (
    <div role="group" aria-label={name} style={{ marginBottom: 16 }}>
      {name && (
        <div translate="no" style={{ ...head, borderBottom: 0, color: 'var(--byk-text)' }}>
          {name}
        </div>
      )}
      <div style={grid}>
        <Field label={kind === 'BL' ? 'MBL OR HBL *' : 'MAWB OR HAWB *'}>
          <select style={box} value={b.level} onChange={e => set({ level: e.target.value })}>
            <option value="">—</option>
            {Object.entries(LEVELS[kind]).map(([code, short]) => (
              <option key={code} value={code} translate="no">
                {short}
              </option>
            ))}
          </select>
        </Field>
        <Field label="TYPE *">
          <select style={box} value={b.type} onChange={e => set({ type: e.target.value })}>
            <option value="">—</option>
            {BILL_TYPES[kind].map(([code, words]) => (
              <option key={code} value={code}>
                {words}
              </option>
            ))}
          </select>
        </Field>
        {COUNTS.map(([k, label, max]) => (
          <Field key={k} label={`${label} *`}>
            <input
              {...{ type: 'number', min: 0, max, style: box, value: b[k] }}
              onChange={e => set({ [k]: e.target.value })}
            />
          </Field>
        ))}
      </div>
    </div>
  )
}

type BillsProps = {
  of: Pick<Papers, 'side' | 'parties'>
  kind: 'BL' | 'AWB'
  bills: BillForm[]
  set: (b: BillForm[]) => void
}
/** The bills the service provider has to make: one for the shipment, or one for each shipper or consignee */
export function BillsBoxes({ of, kind, bills, set }: BillsProps) {
  const each = bills[0]?.party !== null
  const shippers = of.side === 'SHIPPER'
  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ ...head, marginBottom: 12 }}>{kind === 'BL' ? 'BILL OF LADING' : 'AIR WAYBILL'}</div>
      {of.parties.length > 1 && (
        <div role="radiogroup" style={{ marginBottom: 12 }}>
          <Tick one="bill-for" on={!each} set={() => set(billsFor(false, of.parties, bills))}>
            One bill for the whole shipment
          </Tick>
          <Tick one="bill-for" on={each} set={() => set(billsFor(true, of.parties, bills))}>
            {shippers ? 'One bill for each shipper' : 'One bill for each consignee'}
          </Tick>
        </div>
      )}
      {bills.map((b, i) => (
        <BillBoxes
          key={b.party ?? ''}
          {...{ kind, b, name: of.parties.find(p => p.id === b.party)?.name }}
          set={more => set(bills.map((x, at) => (at === i ? { ...x, ...more } : x)))}
        />
      ))}
    </div>
  )
}

type Loadings = Record<string, string>
type LoadingProps = { parties: Papers['parties']; days: Loadings; set: (days: Loadings) => void; must: boolean }
/** The expected loading date of each shipper or consignee */
export function LoadingBoxes({ parties, days, set, must }: LoadingProps) {
  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ ...head, marginBottom: 12 }}>EXPECTED LOADING DATE</div>
      <div style={wide(240)}>
        {parties.map(p => (
          <Field key={p.id} label={p.name + (must ? ' *' : '')}>
            <input
              {...{ type: 'date', style: box, value: days[p.id] ?? '' }}
              onChange={e => set({ ...days, [p.id]: e.target.value })}
            />
          </Field>
        ))}
      </div>
    </div>
  )
}
export function LoadingView({ parties }: { parties: Papers['parties'] }) {
  if (parties.length < 2 || !parties.some(p => p.loading)) return null
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ ...head, marginBottom: 12 }}>EXPECTED LOADING DATE</div>
      <div className="byk-kpi" style={wide(240)}>
        {parties.map(p => (
          <Field shown key={p.id} label={p.name}>
            <Day at={dayOf(p.loading)} />
          </Field>
        ))}
      </div>
    </div>
  )
}
