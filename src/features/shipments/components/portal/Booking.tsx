'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/kit'
import { answerBooking } from '../../data/shipments'
import { formOf, lacking, toSave, type DetailForm, type MyBooking } from '../../lib/journey'
import { Field, grid, Shown } from '../detail/fields'
import { DetailBoxes, DetailsView, Part, RouteView, Standing, Words, Wrong } from '../detail/journeyParts'
import { font } from '../detail/look'
import { Said } from '../detail/TenderRates'

const card: React.CSSProperties = {
  ...{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)', borderRadius: 10 },
  ...{ padding: '20px 24px', marginBottom: 20 },
}
const CARGO = [
  ['kg', 'GROSS WEIGHT (KG)'],
  ['m3', 'VOLUME (CBM)'],
  ['packages', 'PACKAGES'],
] as const

function Cargo({ b }: { b: MyBooking }) {
  return (
    <div className="byk-kpi" style={grid}>
      <Field shown label="EQUIPMENT">
        <Shown value={b.equipment ?? ''} />
      </Field>
      <Field shown label="GOODS">
        {b.goods.map((g, i) => (
          <Shown key={i} value={[g.name, [g.qty, g.uom].filter(Boolean).join(' ')].join(' · ')} />
        ))}
      </Field>
      {CARGO.filter(([k]) => b.cargo?.[k]).map(([k, label]) => (
        <Field key={k} shown label={label}>
          <Shown value={String(b.cargo?.[k])} />
        </Field>
      ))}
    </div>
  )
}

function Answer({ b, onSent }: { b: MyBooking; onSent: (now: MyBooking) => void }) {
  const [form, setForm] = useState<DetailForm>(() => formOf(b.now, b.fields.show))
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const set = (k: keyof DetailForm, v: string) => setForm(f => ({ ...f, [k]: v }))
  const left = lacking(b.fields, form)
  const send = async () => {
    setBusy(true)
    const { data, error } = await answerBooking(createClient(), { p_shipment: b.id, p: toSave(form) })
    setBusy(false)
    if (error) return setWhy(errorText(error))
    onSent(data as MyBooking)
  }
  return (
    <>
      <Said
        text={
          b.booking.asked
            ? 'Confirm these details, or change them to what you can offer.'
            : 'Fill in the details of the booking.'
        }
      />
      <DetailBoxes of={b} keys={b.fields.show} form={form} set={set} must />
      <Words label="REMARK" value={form.remark} set={v => set('remark', v)} />
      <Wrong text={why} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginTop: 18 }}>
        <Btn onClick={send} disabled={busy || left > 0}>
          {busy ? 'SENDING…' : b.booking.asked ? 'CONFIRM THE BOOKING' : 'SEND THE DETAILS'}
        </Btn>
        {left > 0 && (
          <span role="status" style={{ fontFamily: font, fontSize: 13, color: 'var(--byk-dim)' }}>
            {`Fields still empty: ${left}`}
          </span>
        )}
      </div>
    </>
  )
}

/** One booking request in the portal of a service provider (docs/adr/0055) */
export default function Booking({ booking }: { booking: MyBooking }) {
  const [b, setB] = useState(booking)
  const [again, setAgain] = useState(false)
  const asks = b.open && (!b.booking.answered || again)
  const sent = (now: MyBooking) => {
    setB(now)
    setAgain(false)
  }
  return (
    <div style={card}>
      <Part title="ROUTE">
        <RouteView of={b} />
      </Part>
      <Part title="CARGO">
        <Cargo b={b} />
      </Part>
      <Part title="BOOKING">
        <Standing booking={b.booking} of={b} />
        {asks ? <Answer b={b} onSent={sent} /> : <DetailsView of={b} keys={b.fields.show} />}
      </Part>
      {!b.open && <Said text="This request is closed." />}
      {b.open && !asks && (
        <Btn variant="ghost" onClick={() => setAgain(true)}>
          CHANGE THE DETAILS
        </Btn>
      )}
    </div>
  )
}
