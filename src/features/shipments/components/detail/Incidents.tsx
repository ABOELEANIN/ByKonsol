'use client'
import { useRouter } from '@/shared/lib/nav'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf } from '@/shared/lib/answers'
import { Btn, C, errMsg, Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint, RecordWindow, Typed, Value, Word } from '@/shared/ui/register'
import { isoDay } from '@/shared/lib/when'
import { incidentsOf, settleIncident } from '../../data/goods'
import { OUTCOME, qty, type Incident, type Outcome, type SettleForm } from '../../lib/goods'

const said = (i: Incident) =>
  [`${i.order_no} / ${i.line_no}`, i.item_code, `${qty(i.qty)} ${i.uom}`, isoDay(i.at), i.reason, i.evidence]
    .concat(i.reported_by)
    .filter(Boolean)
    .join(' · ')

/** Goods that left while they were held: a manager who did not write it down says how it was settled */
export function Incidents({ shipment }: { shipment: string }) {
  const router = useRouter()
  const db = useMemo(() => createClient(), [])
  const [rows, setRows] = useState<Incident[]>([])
  const [form, setForm] = useState<SettleForm | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await incidentsOf(db, shipment)
    setWhy(error ? errMsg(error) : '')
    if (!error) setRows(rowsOf<Incident>(data))
  }, [db, shipment])
  useEffect(() => void load(), [load])

  async function save(f: SettleForm) {
    setBusy(true)
    const { error } = await settleIncident(db, f)
    setBusy(false)
    setWhy(error ? errMsg(error) : '')
    if (error) return
    setForm(null)
    await load()
    router.refresh()
  }
  const refused = why && (
    <div role="alert" style={{ color: C.red, fontSize: 13 }}>
      {why}
    </div>
  )
  return (
    <div style={{ border: `1px solid ${C.amber}66`, borderRadius: 8, padding: '10px 14px', display: 'grid', gap: 6 }}>
      <div style={{ color: C.amber, fontWeight: 700 }}>GOODS THAT LEFT DURING A HOLD</div>
      {!form && refused}
      {rows.map(i => (
        <div key={i.id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Value>{said(i)}</Value>
          {i.outcome ? (
            <span style={{ color: C.green }}>
              <Word>{OUTCOME[i.outcome]}</Word>{' '}
              <Typed>{[i.outcome_note, i.settled_by].filter(Boolean).join(' · ')}</Typed>
            </span>
          ) : i.mine ? (
            <span style={{ color: C.faint }}>Another person has to settle this</span>
          ) : (
            <Btn small onClick={() => setForm({ id: i.id, outcome: 'BROUGHT_BACK', note: '' })}>
              SETTLE
            </Btn>
          )}
        </div>
      ))}
      {form && (
        <RecordWindow
          kicker="GOODS THAT LEFT DURING A HOLD"
          title="SETTLE"
          busy={busy}
          close={() => setForm(null)}
          save={() => void save(form)}
        >
          {refused}
          <div style={grid}>
            <Field label="HOW IT WAS SETTLED" required>
              <Select
                value={form.outcome}
                onChange={outcome => setForm({ ...form, outcome })}
                options={(Object.keys(OUTCOME) as Outcome[]).map(k => ({ value: k, label: OUTCOME[k] }))}
              />
            </Field>
            <Field label="REASON" required>
              <Input value={form.note} maxLength={2000} onChange={e => setForm({ ...form, note: e.target.value })} />
            </Field>
          </div>
          <Hint>This gives no right to ship more, to declare the goods, to a refund or to close anything.</Hint>
        </RecordWindow>
      )}
    </div>
  )
}
