'use client'
import { useEffect, useState } from 'react'
import { IMPORT_PURPOSES } from '@/features/customs/names'
import type { Db } from '@/infra/supabase/types'
import { recordOf } from '@/shared/lib/answers'
import { dayText } from '@/shared/lib/when'
import { Btn, C, errMsg, Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint, Tick, Typed, Value, Word } from '@/shared/ui/register'
import { itemCustoms, itemCustomsSave } from '../../data/items'
import {
  otherCodes,
  PROFILE_STATES,
  profileForm,
  purposeName,
  toggled,
  type ItemCustoms as Customs,
  type ProfileForm,
} from '../../lib/customsProfile'

const small: React.CSSProperties = { color: C.sec, fontSize: 13 }
const head: React.CSSProperties = { color: C.text, fontSize: 12, fontWeight: 700, margin: '16px 0 6px' }
const row: React.CSSProperties = {
  ...{ ...small, display: 'flex', flexWrap: 'wrap', gap: '4px 12px', padding: '6px 0' },
  ...{ borderBottom: `1px solid ${C.border}` },
}

function Profiles({ c }: { c: Customs }) {
  if (!c.profiles.length) return <Hint>No customs profile is approved for this item yet.</Hint>
  return c.profiles.map(p => (
    <div key={p.at} style={{ ...row, opacity: p.state === 'COUNTS_NOW' ? 1 : 0.65 }}>
      <Value>{[p.hs, p.origin, p.manufacturer].filter(Boolean).join(' · ')}</Value>
      {p.purpose && <Word>{purposeName(p.purpose) ?? p.purpose}</Word>}
      <Value>{p.authorities.join(', ')}</Value>
      <span style={{ color: p.state === 'COUNTS_NOW' ? C.green : C.faint }}>{PROFILE_STATES[p.state]}</span>
      {p.until && (
        <span>
          <Word>Until</Word> <Value>{dayText(p.until)}</Value>
        </span>
      )}
      <Value>{[p.by, dayText(p.at)].filter(Boolean).join(' · ')}</Value>
      {p.note && <Typed>{p.note}</Typed>}
    </div>
  ))
}

/** Every ICD in which customs took a code for this item */
function Accepted({ c }: { c: Customs }) {
  if (!c.accepted.length) return null
  return (
    <>
      <h3 style={head}>HS CODES ACCEPTED BY CUSTOMS</h3>
      {otherCodes(c) > 0 && <Hint>Customs took another code. Decide whether the company HS code should change.</Hint>}
      {c.accepted.map(a => (
        <div key={`${a.declaration} ${a.line}`} style={row}>
          <Value>{`${a.declaration ?? '—'} / ${a.line}`}</Value>
          <Value>{dayText(a.on)}</Value>
          <Value>{`${a.declared} / ${a.accepted}`}</Value>
        </div>
      ))}
    </>
  )
}

type FormProps = { c: Customs; busy: boolean; save: (f: ProfileForm) => void; stop: () => void }
function Form({ c, busy, save, stop }: FormProps) {
  const [f, set] = useState(() => profileForm(c))
  const up = (p: Partial<ProfileForm>) => set({ ...f, ...p })
  const text = (k: 'hs' | 'origin' | 'manufacturer' | 'note', most: number) => (
    <Input value={f[k]} maxLength={most} onChange={e => up({ [k]: e.target.value })} />
  )
  return (
    <>
      <div style={grid}>
        <Field label="COMPANY HS CODE" required>
          {text('hs', 16)}
        </Field>
        <Field label="COUNTRY OF ORIGIN">
          <Input
            value={f.origin}
            maxLength={2}
            placeholder="2 letters"
            onChange={e => up({ origin: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="MANUFACTURER">{text('manufacturer', 200)}</Field>
        <Field label="NORMAL IMPORT PURPOSE">
          <Select value={f.purpose} placeholder="—" onChange={purpose => up({ purpose })} options={IMPORT_PURPOSES} />
        </Field>
        <Field label="VALID UNTIL">
          <Input type="date" value={f.until} onChange={e => up({ until: e.target.value })} />
        </Field>
        <Field label="NOTE">{text('note', 1000)}</Field>
      </div>
      <h3 style={head}>AUTHORITIES TO ASK</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
        {c.authorities.map(a => (
          <Tick
            key={a.code}
            on={f.authorities.includes(a.code)}
            set={() => up({ authorities: toggled(f.authorities, a.code) })}
          >
            {a.name}
          </Tick>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <Btn small disabled={busy || !f.hs.trim()} onClick={() => save(f)}>
          APPROVE THE PROFILE
        </Btn>
        <Btn small variant="ghost" disabled={busy} onClick={stop}>
          CANCEL
        </Btn>
      </div>
    </>
  )
}

type Props = { db: Db; item: string; flash: (m: string, ok?: boolean) => void; onSaved: (hs: string) => void }
/** The customs side of one item: the approved profile, those before it, and what customs accepted */
export default function ItemCustoms({ db, item, flash, onSaved }: Props) {
  const [c, setC] = useState<Customs | null>(null)
  const [edits, setEdits] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    void itemCustoms(db, item).then(({ data }) => live && setC(recordOf<Customs>(data)))
    return () => void (live = false)
  }, [db, item])
  if (!c) return null
  const save = async (f: ProfileForm) => {
    setBusy(true)
    const { data, error } = await itemCustomsSave(db, { ...f, item })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('The customs profile is approved')
    setC(recordOf<Customs>(data))
    setEdits(false)
    onSaved(f.hs)
  }
  return (
    <section style={{ marginTop: 20, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
      <h3 style={{ ...head, marginTop: 0 }}>CUSTOMS PROFILE</h3>
      {edits ? <Form {...{ c, busy, save }} stop={() => setEdits(false)} /> : <Profiles c={c} />}
      {c.may && !edits && (
        <Btn small variant="ghost" onClick={() => setEdits(true)}>
          {c.profiles.length ? 'APPROVE A NEW PROFILE' : 'APPROVE A CUSTOMS PROFILE'}
        </Btn>
      )}
      <Accepted c={c} />
    </section>
  )
}
