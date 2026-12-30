'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/kit'
import { answerBooking, mailBooking, saveBooking, sendBooking } from '../../data/shipments'
import { firstBills, lackingBills, type BillForm } from '../../lib/bills'
import {
  answerKeys,
  formOf,
  lacking,
  lackingAnswer,
  loadingsOf,
  toSave,
  type DetailForm,
  type DetailKey,
  type Journey,
} from '../../lib/journey'
import { lackingUnits, trucksOf, unitForm, unitsToSave, withoutTrucks, type UnitForm } from '../../lib/units'
import { BillsBoxes, LoadingBoxes } from './bookingBoxes'
import { DetailBoxes, Words, Wrong } from './journeyParts'
import { Tick } from './Tick'
import { UnitBoxes } from './unitBoxes'

export type Doing = 'send' | 'answer' | 'edit'
const ACTUAL: DetailKey[] = ['atd', 'ata']
const BUTTON = { send: 'SEND THE REQUEST', answer: 'SAVE THE ANSWER', edit: 'SAVE' } as const

/** The two paths of a request: with the details, or blank */
function Paths({ blank, set, provider }: { blank: boolean; set: (blank: boolean) => void; provider: string }) {
  return (
    <div role="group" aria-label="REQUEST A BOOKING" style={{ marginBottom: 14 }}>
      <Tick one="booking-path" on={!blank} set={() => set(false)}>
        We fill in the details, the service provider confirms them
      </Tick>
      <Tick one="booking-path" on={blank} set={() => set(true)}>
        Send it blank, the service provider fills in the details
      </Tick>
      <div style={{ fontSize: 13, color: 'var(--byk-dim)', marginTop: 4 }}>
        <span>Goes to</span>: <span translate="no">{provider}</span>
      </div>
    </div>
  )
}

type ButtonsProps = { words: string; busy: boolean; left: number; go: () => void; cancel: () => void }
const Buttons = ({ words, busy, left, go, cancel }: ButtonsProps) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 16 }}>
    <Btn onClick={go} disabled={busy || left > 0}>
      {busy ? 'SENDING…' : words}
    </Btn>
    <Btn variant="ghost" onClick={cancel} disabled={busy}>
      CANCEL
    </Btn>
    {left > 0 && (
      <span role="status" style={{ fontSize: 13, color: 'var(--byk-dim)' }}>{`Fields still empty: ${left}`}</span>
    )}
  </div>
)

type Props = { id: string; journey: Journey; doing: Doing; onDone: (now?: Journey) => void }
/** A date for each shipper or consignee, unless the trucks have the dates */
const eachDate = (j: Journey) => j.parties.length > 1 && !trucksOf(j.units).length

/** Which parts a form has: a request asks for the bills, an answer has the confirmation number and the loading dates, a correction has both */
function partsOf(j: Journey, doing: Doing) {
  const answer = doing === 'answer' || (doing === 'edit' && !!j.booking)
  return {
    keys: [...j.fields.show, ...(answer ? answerKeys(j) : []), ...(doing === 'edit' ? ACTUAL : [])],
    bills: j.fields.bill && (doing === 'send' || (doing === 'edit' && j.bills.length > 0)) ? j.fields.bill : null,
    loadings: answer && eachDate(j),
  }
}

type Filled = { form: DetailForm; lines: UnitForm; days: Record<string, string>; bills: BillForm[] }
/** The boxes still empty: the details with every truck, those of an answer, and those of the bills */
const lackingAll = (j: Journey, doing: Doing, blank: boolean, { form, lines, days, bills }: Filled) =>
  (doing === 'edit' || blank ? 0 : lacking(j.fields, form) + lackingUnits(trucksOf(j.units), lines)) +
  (doing === 'answer' ? lackingAnswer(j, form, days) : 0) +
  lackingBills(bills)

/** What is filled in, and where it goes when the button is pressed */
function useJourneyForm({ id, journey, doing, onDone }: Props) {
  const j = withoutTrucks(journey)
  const trucks = trucksOf(j.units)
  const parts = partsOf(j, doing)
  const [form, setForm] = useState<DetailForm>(() => formOf(j, parts.keys))
  const [bills, setBills] = useState<BillForm[]>(() => firstBills(j))
  const [days, setDays] = useState(() => loadingsOf(j.parties))
  const [lines, setLines] = useState(() => unitForm(trucks, j.fields))
  const [blank, setBlank] = useState(false)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')

  const empty = doing === 'send' && blank
  const run = () => {
    const units = trucks.length > 0 && !empty && { units: unitsToSave(trucks, lines, j.fields) }
    const more = { ...(parts.bills && { bills }), ...(parts.loadings && { loadings: days }), ...units }
    const [db, args] = [createClient(), { p_shipment: id, p: { ...toSave(j.fields, form), ...more } }]
    if (doing === 'edit') return saveBooking(db, args)
    return doing === 'answer' ? answerBooking(db, args) : sendBooking(db, { ...args, p_blank: blank })
  }
  const go = async () => {
    setBusy(true)
    const { data, error } = await run()
    const mailed = !error && doing === 'send' && (await mailBooking(id))
    setBusy(false)
    if (error) return setWhy(errorText(error))
    const now = data as Journey
    onDone(mailed && now.booking ? { ...now, booking: { ...now.booking, mailed: new Date().toISOString() } } : now)
  }
  const set = (k: keyof DetailForm, v: string) => setForm(f => ({ ...f, [k]: v }))
  const left = lackingAll(j, doing, empty, { form, lines, days, bills: parts.bills ? bills : [] })
  return {
    j,
    trucks,
    lines,
    setLines,
    parts,
    form,
    set,
    bills,
    setBills,
    days,
    setDays,
    blank,
    setBlank,
    empty,
    left,
    busy,
    why,
    go,
  }
}

/** The boxes of THE JOURNEY: a request, an answer that came by phone or e-mail, or a correction */
export function JourneyForm(props: Props) {
  const { doing, onDone } = props
  const f = useJourneyForm(props)
  const { j, parts, form, set, trucks } = f
  const must = doing !== 'edit'
  return (
    <>
      {doing === 'send' && <Paths blank={f.blank} set={f.setBlank} provider={j.provider ?? ''} />}
      {!f.empty && (
        <>
          <DetailBoxes of={j} keys={parts.keys} form={form} set={set} must={must} />
          <UnitBoxes {...{ of: j, units: trucks, form: f.lines, set: f.setLines, must }} />
        </>
      )}
      {parts.loadings && <LoadingBoxes parties={j.parties} days={f.days} set={f.setDays} must={doing === 'answer'} />}
      {parts.bills && <BillsBoxes of={j} kind={parts.bills} bills={f.bills} set={f.setBills} />}
      {doing === 'send' && <Words label="NOTE FOR THE SERVICE PROVIDER" value={form.note} set={v => set('note', v)} />}
      {doing === 'answer' && <Words label="REMARK" value={form.remark} set={v => set('remark', v)} />}
      <Wrong text={f.why} />
      <Buttons words={BUTTON[doing]} busy={f.busy} left={f.left} go={f.go} cancel={() => onDone()} />
    </>
  )
}
