'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/kit'
import { answerBooking } from '../../data/shipments'
import {
  answerKeys,
  formOf,
  lacking,
  lackingAnswer,
  loadingsOf,
  toSave,
  type DetailForm,
  type MyBooking,
} from '../../lib/journey'
import { LoadingBoxes, LoadingView } from '../detail/bookingBoxes'
import { AfterBooking } from '../detail/bookingPapers'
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

/** The number of the shipment by its flow (docs/adr/0065) */
function Numbers({ b }: { b: MyBooking }) {
  if (b.acids)
    return (
      <Field shown label="ACID NUMBER">
        {b.acids.map(a => (
          <Shown key={a.party ?? ''} value={a.no ?? ''} />
        ))}
      </Field>
    )
  const no = b.lcn ?? b.ucrd?.no
  if (!no) return null
  return (
    <Field shown label={b.lcn ? 'LOCAL CONSIGNMENT NUMBER DOCUMENT (LCND)' : 'UCRD NUMBER'}>
      <Shown value={no} />
    </Field>
  )
}

function Cargo({ b }: { b: MyBooking }) {
  return (
    <div className="byk-kpi" style={grid}>
      <Field shown label="EQUIPMENT">
        <Shown value={b.equipment ?? ''} />
      </Field>
      <Field shown label={b.side === 'SHIPPER' ? 'SHIPPER' : 'CONSIGNEE'}>
        {b.parties.map(p => (
          <Shown key={p.id} value={p.name} />
        ))}
      </Field>
      <Numbers b={b} />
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
  const keys = [...b.fields.show, ...answerKeys(b)]
  const several = b.parties.length > 1
  const [form, setForm] = useState<DetailForm>(() => formOf(b, keys))
  const [days, setDays] = useState(() => loadingsOf(b.parties))
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const set = (k: keyof DetailForm, v: string) => setForm(f => ({ ...f, [k]: v }))
  const left = lacking(b.fields, form) + lackingAnswer(b, form, days)
  const send = async () => {
    setBusy(true)
    const { data, error } = await answerBooking(createClient(), {
      ...{ p_shipment: b.id, p: { ...toSave(b.fields, form), ...(several && { loadings: days }) } },
    })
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
      <DetailBoxes of={b} keys={keys} form={form} set={set} must />
      {several && <LoadingBoxes parties={b.parties} days={days} set={setDays} must={b.fields.answer_need.length > 0} />}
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
        {asks ? (
          <Answer b={b} onSent={sent} />
        ) : (
          <>
            <DetailsView of={b} keys={[...b.fields.show, ...answerKeys(b)]} />
            <LoadingView parties={b.parties} />
          </>
        )}
      </Part>
      {!b.running && <Said text="This request is closed." />}
      {b.open && !asks && (
        <div style={{ marginBottom: 20 }}>
          <Btn variant="ghost" onClick={() => setAgain(true)}>
            CHANGE THE DETAILS
          </Btn>
        </div>
      )}
      <AfterBooking<MyBooking> {...{ id: b.id, of: b, may: true, logistics: false, onDone: setB }} />
    </div>
  )
}
