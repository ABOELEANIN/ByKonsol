'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/kit'
import { answerBooking, mailBooking, saveBooking, sendBooking } from '../../data/shipments'
import { formOf, lacking, toSave, type DetailForm, type DetailKey, type Journey } from '../../lib/journey'
import { DetailBoxes, Words, Wrong } from './journeyParts'
import { Tick } from './Tick'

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
/** What is filled in, and where it goes when the button is pressed */
function useJourneyForm({ id, journey: j, doing, onDone }: Props, keys: DetailKey[]) {
  const [form, setForm] = useState<DetailForm>(() => formOf(j.now, keys))
  const [blank, setBlank] = useState(false)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')

  const run = () => {
    const [db, args] = [createClient(), { p_shipment: id, p: toSave(form) }]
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
  return { form, set, blank, setBlank, busy, why, go }
}

/** The boxes of THE JOURNEY: a request, an answer that came by phone or e-mail, or a correction */
export function JourneyForm(props: Props) {
  const { journey: j, doing, onDone } = props
  const keys = doing === 'edit' ? [...j.fields.show, ...ACTUAL] : j.fields.show
  const { form, set, blank, setBlank, busy, why, go } = useJourneyForm(props, keys)
  const empty = doing === 'send' && blank
  const left = doing === 'edit' || empty ? 0 : lacking(j.fields, form)
  return (
    <>
      {doing === 'send' && <Paths blank={blank} set={setBlank} provider={j.provider ?? ''} />}
      {!empty && <DetailBoxes of={j} keys={keys} form={form} set={set} must={doing !== 'edit'} />}
      {doing === 'send' && <Words label="NOTE FOR THE SERVICE PROVIDER" value={form.note} set={v => set('note', v)} />}
      {doing === 'answer' && <Words label="REMARK" value={form.remark} set={v => set('remark', v)} />}
      <Wrong text={why} />
      <Buttons words={BUTTON[doing]} busy={busy} left={left} go={go} cancel={() => onDone()} />
    </>
  )
}
