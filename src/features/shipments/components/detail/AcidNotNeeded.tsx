'use client'
// A purchase inside Egypt with a zone on one side: a person may record that no ACID is required, with the reason and the paper
// (docs/adr/0084). It counts for this vendor until one of the two places changes.
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn } from '@/shared/ui/kit'
import { shipmentJourney } from '../../data/pages'
import { saveAcidExemption } from '../../data/shipments'
import type { AcidExemption, Journey } from '../../lib/journey'
import { useChange } from './bookingPapers'
import { box, Day, Field, Shown, wide } from './fields'
import { Part, Wrong } from './journeyParts'

/** Saves, and gives back the whole journey: with an exemption the booking no longer asks for a number */
async function saved(id: string, p: { reason: string; paper: string } | { end: true }) {
  const db = createClient()
  const { error } = await saveAcidExemption(db, { p_shipment: id, p })
  return error ? { data: null, error } : shipmentJourney(db, id)
}

const EMPTY = { reason: '', paper: '' }
type Props = { id: string; of: AcidExemption; may: boolean; onDone: (now: Journey) => void }

function Kept({ now }: { now: NonNullable<AcidExemption['now']> }) {
  return (
    <div className="byk-kpi" style={wide(200)}>
      <Field shown label="REASON">
        <Shown words value={now.reason} />
      </Field>
      <Field shown label="PAPER THAT PROVES IT">
        <Shown value={now.paper} />
      </Field>
      <Field shown label="RECORDED BY">
        <Shown value={now.by ?? ''} />
      </Field>
      <Field shown label="RECORDED ON">
        <Day at={now.on} />
      </Field>
    </div>
  )
}

export default function AcidNotNeeded({ id, of, may, onDone }: Props) {
  const [form, setForm] = useState<typeof EMPTY | null>(null)
  const c = useChange<Journey>(now => {
    setForm(null)
    onDone(now)
  })
  const change = may && of.may
  if (of.now)
    return (
      <Part title="ACID NOT REQUIRED">
        <Kept now={of.now} />
        <Wrong text={c.why} />
        {change && (
          <Btn small variant="ghost" disabled={c.busy} onClick={() => void c.run(saved(id, { end: true }))}>
            AN ACID IS REQUIRED
          </Btn>
        )}
      </Part>
    )
  if (!change) return null
  if (!form)
    return (
      <div style={{ marginBottom: 20 }}>
        <Btn small variant="ghost" onClick={() => setForm(EMPTY)}>
          NO ACID IS REQUIRED
        </Btn>
      </div>
    )
  const text = (key: keyof typeof EMPTY, label: string, max: number) => (
    <Field label={`${label} *`}>
      <input
        style={box}
        value={form[key]}
        maxLength={max}
        onChange={e => setForm({ ...form, [key]: e.target.value })}
      />
    </Field>
  )
  return (
    <Part title="ACID NOT REQUIRED">
      <div style={wide(280)}>
        {text('reason', 'REASON', 1000)}
        {text('paper', 'PAPER THAT PROVES IT', 200)}
      </div>
      <Wrong text={c.why} />
      <div style={{ display: 'flex', gap: 10 }}>
        <Btn
          small
          disabled={c.busy || !form.reason.trim() || !form.paper.trim()}
          onClick={() => void c.run(saved(id, form))}
        >
          SAVE
        </Btn>
        <Btn small variant="ghost" onClick={() => setForm(null)}>
          CANCEL
        </Btn>
      </div>
    </Part>
  )
}
