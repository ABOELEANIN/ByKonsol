'use client'
import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn } from '@/shared/ui/kit'
import { saveHsAccepted } from '../../data/shipments'
import { DECISIONS, dutyOf, moneyOf, replaced, type HsAccepted, type HsLine } from '../../lib/customsCodes'
import { useChange } from './bookingPapers'
import { PlanFrame } from './EditCard'
import { box, Day, Field, grid, Shown, wide } from './fields'
import { Words, Wrong } from './journeyParts'
import { font } from './look'

const text: React.CSSProperties = { fontFamily: font, fontSize: 13, color: 'var(--byk-text)' }
const block: React.CSSProperties = { ...text, borderBottom: '1px solid var(--byk-border)', padding: '12px 0' }
const buttons: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12 }

type PartProps = { l: HsLine; set: (l: HsLine) => void }

function Enter({ l, set }: PartProps) {
  const [form, setForm] = useState<{ hs: string; on: string; reference: string; note: string } | null>(null)
  const c = useChange<HsLine>(x => {
    setForm(null)
    set(x)
  })
  if (!form)
    return (
      <div style={buttons}>
        <Btn
          small
          variant="ghost"
          onClick={() =>
            setForm({
              ...{ hs: l.accepted ?? l.company, on: l.on ?? '', reference: l.reference ?? '', note: l.note ?? '' },
            })
          }
        >
          {l.accepted ? 'CHANGE THE ACCEPTED CODE' : 'ENTER THE CODE CUSTOMS ACCEPTED'}
        </Btn>
      </div>
    )
  const up = (p: Partial<typeof form>) => setForm({ ...form, ...p })
  return (
    <>
      <div style={{ ...grid, marginTop: 12 }}>
        <Field label="HS CODE ACCEPTED BY CUSTOMS *">
          <input
            inputMode="numeric"
            maxLength={16}
            style={box}
            value={form.hs}
            onChange={e => up({ hs: e.target.value })}
          />
        </Field>
        <Field label="DAY">
          <input type="date" style={box} value={form.on} onChange={e => up({ on: e.target.value })} />
        </Field>
        <Field label="REFERENCE">
          <input maxLength={200} style={box} value={form.reference} onChange={e => up({ reference: e.target.value })} />
        </Field>
      </div>
      <Words label="NOTE" value={form.note} set={note => up({ note })} />
      <Wrong text={c.why} />
      <div style={buttons}>
        <Btn
          disabled={c.busy || !form.hs.trim()}
          onClick={() => c.run(saveHsAccepted(createClient(), { ...form, line: l.line }))}
        >
          SAVE
        </Btn>
        <Btn variant="ghost" disabled={c.busy} onClick={() => setForm(null)}>
          CANCEL
        </Btn>
      </div>
    </>
  )
}

/** The codes differ: a manager says with a reason whether to open a dispute. The release does not wait for it. */
function Decide({ l, set }: PartProps) {
  const [why, setWhy] = useState('')
  const c = useChange<HsLine>(set)
  const choose = (decision: string) =>
    c.run(saveHsAccepted(createClient(), { line: l.line, action: 'DECIDE', decision, why }))
  return (
    <>
      <Words label="WHY YOU OPEN A DISPUTE OR NOT *" value={why} set={setWhy} />
      <Wrong text={c.why} />
      <div style={buttons}>
        <Btn disabled={c.busy || !why.trim()} onClick={() => choose('OPEN_DISPUTE')}>
          OPEN A DISPUTE
        </Btn>
        <Btn variant="ghost" disabled={c.busy || !why.trim()} onClick={() => choose('NO_DISPUTE')}>
          ACCEPT WITHOUT A DISPUTE
        </Btn>
      </div>
    </>
  )
}

function Decided({ l }: { l: HsLine }) {
  if (!l.differs) return null
  if (!l.decision) return <div style={{ color: '#F59E0B', marginTop: 10 }}>The codes differ. A decision is open.</div>
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 10 }}>
      <span>{DECISIONS[l.decision]}</span>
      <Shown words value={l.why ?? ''} />
      <Shown value={l.decided_by ?? ''} />
      {l.decided_at && <Day at={l.decided_at} />}
    </div>
  )
}

function Line({ l, a, set }: PartProps & { a: HsAccepted }) {
  return (
    <div style={block}>
      <div className="byk-kpi" style={wide(150)}>
        <Field shown label="DECLARATION / LINE">
          <Shown value={`${l.declaration ?? '—'} / ${l.line_no}`} />
        </Field>
        <Field shown label="GOODS">
          <Shown value={[l.item, l.name !== l.item && l.name].filter(Boolean).join(' · ')} />
        </Field>
        <Field shown label="COMPANY HS CODE">
          <Shown value={l.company} />
        </Field>
        <Field shown label="HS CODE ACCEPTED BY CUSTOMS">
          <Shown value={l.accepted ?? ''} />
        </Field>
        <Field shown label="DUTY">
          <Shown value={dutyOf(l)} />
        </Field>
        <Field shown label="DIFFERENCE IN DUTY">
          <Shown value={moneyOf(l) ?? ''} />
        </Field>
      </div>
      <Decided l={l} />
      {a.decides && l.differs && !l.decision && <Decide l={l} set={set} />}
      {a.may && <Enter l={l} set={set} />}
    </div>
  )
}

/** For each line of each ICD: the code of the company, the one customs accepted, the difference in duty and the decision */
export default function HsAcceptedCard({ codes }: { codes: HsAccepted | null }) {
  const router = useRouter()
  const [lines, setLines] = useState(codes?.lines ?? [])
  if (!codes) return null
  const set = (one: HsLine) => {
    setLines(all => replaced(all, one))
    router.refresh()
  }
  return (
    <PlanFrame id="shipment-hs-accepted" title="HS CODES ACCEPTED BY CUSTOMS">
      {!lines.length && <div style={text}>No import declaration is at customs yet.</div>}
      {lines.map(l => (
        <Line key={l.line} {...{ l, a: codes, set }} />
      ))}
    </PlanFrame>
  )
}
