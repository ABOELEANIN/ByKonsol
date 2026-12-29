'use client'
// The parts of STEP 4 that the Logistics team and the service provider share: the steps until the goods are on board, and the bills
// with their drafts (docs/adr/0062). Every change gives back the whole booking, as the reader may see it.
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/kit'
import { bookingStep, decideDraft, draftUrl, sendDraft } from '../../data/shipments'
import { LEVELS, stepName, typeName } from '../../lib/bills'
import { dayOf, type Bill, type Journey, type Step } from '../../lib/journey'
import { box, Day, Field, grid, Moment, Shown } from './fields'
import { font } from './look'
import { Part, Words, Wrong } from './journeyParts'

type Answer = PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>
/** Sends one change at a time, and says why it was refused */
export function useChange<T>(onDone: (now: T) => void) {
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const run = async (answer: Answer) => {
    setBusy(true)
    const { data, error } = await answer
    setBusy(false)
    setWhy(error ? errorText(error) : '')
    if (!error) onDone(data as T)
    return !error
  }
  return { busy, why, run }
}
type Change = ReturnType<typeof useChange>
const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'center' }
const line: React.CSSProperties = { ...row, borderBottom: '1px solid var(--byk-border)', padding: '10px 0' }

function StepRow({ s, mode, may, save }: { s: Step; mode: string; may: boolean; save: (on: string | null) => void }) {
  const [on, setOn] = useState(dayOf(s.on))
  const name = stepName(s.code, mode)
  return (
    <div style={line}>
      <span aria-hidden style={{ color: s.on ? '#22C55E' : 'var(--byk-dim)', fontWeight: 700 }}>
        {s.on ? '✓' : '○'}
      </span>
      <span style={{ flex: '1 1 220px', fontFamily: font, fontSize: 14, color: 'var(--byk-text)' }}>{name}</span>
      {may ? (
        <>
          <input
            type="date"
            aria-label={name}
            value={on}
            onChange={e => setOn(e.target.value)}
            style={{ ...box, width: 170 }}
          />
          <Btn small variant="ghost" disabled={on === dayOf(s.on)} onClick={() => save(on || null)}>
            SAVE
          </Btn>
        </>
      ) : (
        <Day at={dayOf(s.on)} />
      )}
    </div>
  )
}

/** Pressed once, it opens a box for what has to be corrected */
function Decide({ busy, decide }: { busy: boolean; decide: (ok: boolean, note: string) => void }) {
  const [note, setNote] = useState<string | null>(null)
  return (
    <div style={{ width: '100%' }}>
      {note !== null && <Words label="WHAT HAS TO BE CORRECTED" value={note} set={setNote} />}
      <div style={{ ...row, marginTop: 10 }}>
        {note === null && (
          <Btn small disabled={busy} onClick={() => decide(true, '')}>
            APPROVE THE DRAFT
          </Btn>
        )}
        <Btn
          small
          variant="ghost"
          disabled={busy || note?.trim() === ''}
          onClick={() => (note === null ? setNote('') : decide(false, note))}
        >
          SEND BACK
        </Btn>
        {note !== null && (
          <Btn small variant="ghost" onClick={() => setNote(null)}>
            CANCEL
          </Btn>
        )}
      </div>
    </div>
  )
}

const SAID = [
  ['The draft waits for the approval of the Logistics team', '#F97316'],
  ['The draft is approved', '#22C55E'],
  ['The draft has to be corrected', '#EF4444'],
]
function DraftSaid({ b }: { b: Bill }) {
  if (!b.draft) return <span style={{ color: 'var(--byk-dim)' }}>No draft was sent yet</span>
  const [text, color] = SAID[b.approved === null ? 0 : b.approved ? 1 : 2]
  return (
    <>
      <span style={{ color, fontWeight: 700 }}>{text}</span>
      <Moment at={b.decided ?? b.draft.at} />
      {b.note && <Shown value={b.note} />}
    </>
  )
}

/** The file of the draft, opened by a link that works for five minutes */
function DraftFile({ draft, say }: { draft: NonNullable<Bill['draft']>; say: (why: string) => void }) {
  const open = async () => {
    const { data, error } = await draftUrl(createClient(), draft.path)
    if (error) return say(errorText(error))
    window.open(data.signedUrl, '_blank', 'noopener')
  }
  return (
    <Btn small variant="ghost" onClick={open}>
      <span translate="no">{`${draft.file} (${draft.no})`}</span>
    </Btn>
  )
}

function SendDraft({ again, busy, send }: { again: boolean; busy: boolean; send: (file: File) => void }) {
  return (
    <label style={{ color: '#129AF1', fontFamily: font, fontSize: 13, cursor: 'pointer', fontWeight: 700 }}>
      <span>{again ? 'SEND A NEW DRAFT' : 'SEND THE DRAFT'}</span>
      <input
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
        disabled={busy}
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) send(file)
        }}
      />
    </label>
  )
}

const billFacts = (b: Bill, kind: 'BL' | 'AWB'): [string, string, boolean][] => [
  ['BILL', LEVELS[kind][b.level], false],
  ['TYPE', typeName(b.type), true],
  ['NUMBER OF ORIGINALS', String(b.originals), false],
  ['NUMBER OF COPIES', String(b.copies), false],
]
type BillProps = { folder: string; b: Bill; kind: 'BL' | 'AWB'; sends: boolean; decides: boolean; c: Change }
function BillRow({ folder, b, kind, sends, decides, c }: BillProps) {
  const [why, setWhy] = useState('')
  const waits = !!b.draft && b.approved === null
  return (
    <div style={{ borderBottom: '1px solid var(--byk-border)', padding: '12px 0' }}>
      <div className="byk-kpi" style={grid}>
        {b.name && (
          <Field shown label="FOR">
            <Shown value={b.name} />
          </Field>
        )}
        {billFacts(b, kind).map(([label, value, words]) => (
          <Field shown key={label} label={label}>
            <Shown value={value} words={words} />
          </Field>
        ))}
      </div>
      <div style={{ ...row, marginTop: 10, fontFamily: font, fontSize: 14 }}>
        <DraftSaid b={b} />
        {b.draft && <DraftFile draft={b.draft} say={setWhy} />}
        {sends && !b.approved && (
          <SendDraft
            again={!!b.draft}
            busy={c.busy}
            send={file => c.run(sendDraft(createClient(), folder, b.id, file))}
          />
        )}
        {decides && waits && (
          <Decide
            busy={c.busy}
            decide={(ok, note) => c.run(decideDraft(createClient(), { p_bill: b.id, p_ok: ok, p_note: note }))}
          />
        )}
      </div>
      <Wrong text={why} />
    </div>
  )
}

type Of = Pick<Journey, 'fields' | 'folder' | 'steps' | 'bills' | 'running' | 'booking' | 'finished'>
type Props<T> = { id: string; of: Of; may: boolean; logistics: boolean; onDone: (now: T) => void }
/** After the booking is confirmed: the steps until the goods are on board, and the drafts of the bills */
export function AfterBooking<T>({ id, of, may, logistics, onDone }: Props<T>) {
  const c = useChange(onDone)
  const { bill, mode } = of.fields
  const works = may && of.running && !!of.booking?.answered
  return (
    <>
      {!!of.booking?.answered && (
        <Part title="STEPS UNTIL LOADED">
          {of.steps.map(s => (
            <StepRow
              key={`${s.code} ${s.on}`}
              {...{ s, mode, may: works && !c.busy }}
              save={on => c.run(bookingStep(createClient(), id, s.code, on))}
            />
          ))}
        </Part>
      )}
      {bill && of.bills.length > 0 && (
        <Part title={bill === 'BL' ? 'BILL OF LADING AND ITS DRAFT' : 'AIR WAYBILL AND ITS DRAFT'}>
          {of.bills.map(b => (
            <BillRow
              key={b.id}
              {...{ folder: of.folder, b, kind: bill, c, sends: works, decides: works && logistics }}
            />
          ))}
        </Part>
      )}
      <Wrong text={c.why} />
      {of.finished && (
        <div role="status" style={{ fontFamily: font, fontSize: 14, fontWeight: 700, color: '#22C55E' }}>
          The goods are loaded and every draft is approved: STEP 4 is finished.
        </div>
      )}
    </>
  )
}
