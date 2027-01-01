'use client'
// Settings > SHIPMENT STATUS SETTINGS, second part (docs/adr/0096): the names and colours of the eight statuses of a shipment, and own ones
// with their place and the event that sets them.
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { Btn, errMsg, Field, Input, Select, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { saveStatusValues, statusValues } from '../data/map'
import { STANDARD_LOOK, type EventCode, type KeptStatus } from '../lib/statuses'
import {
  AREAS,
  incomplete,
  newValue,
  standardOf,
  STANDARD_VALUES,
  type StatusValue,
  valuesToKeep,
} from '../lib/statusValues'

const line = '1px solid var(--byk-border)'
const small: CSSProperties = { fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }
const wide: CSSProperties = { flex: '1 1 180px', maxWidth: 260 }

type Choice = { value: string; label: string }
type RowProps = {
  v: StatusValue
  places: Choice[]
  events: Choice[]
  set: (part: Partial<StatusValue>) => void
  remove: () => void
}

function ValueRow({ v, places, events, set, remove }: RowProps) {
  const standard = standardOf(v)
  return (
    <section
      aria-label={v.own ? 'Own status' : standard.label}
      style={{ ...row, borderTop: line, padding: '10px 20px' }}
    >
      <Field label="COLOUR">
        <Input
          type="color"
          value={v.color || standard.color}
          style={{ width: 48, height: 38, padding: 2, cursor: 'pointer' }}
          onChange={e => set({ color: e.target.value.toUpperCase() })}
        />
      </Field>
      <div style={wide}>
        <Field label="NAME" required={v.own}>
          <Input
            value={v.name ?? ''}
            maxLength={40}
            placeholder={standard.label}
            onChange={e => set({ name: e.target.value })}
          />
        </Field>
      </div>
      {v.own && (
        <>
          <div style={wide}>
            <Field label="STANDS BEHIND" required>
              <Select value={v.after ?? ''} options={places} placeholder="SELECT" onChange={after => set({ after })} />
            </Field>
          </div>
          <div style={wide}>
            <Field label="EVENT THAT SETS IT" required>
              <Select value={v.event ?? ''} options={events} placeholder="SELECT" onChange={event => set({ event })} />
            </Field>
          </div>
          <Btn variant="ghost" onClick={remove}>
            REMOVE
          </Btn>
        </>
      )}
    </section>
  )
}

/** Where an own status can stand: behind each value of the app in this area, with the name it has now */
function placesOf(area: string, list: StatusValue[], logistics: KeptStatus[]): Choice[] {
  if (area === 'LOGISTICS')
    return logistics.map(s => ({ value: s.code, label: s.name ?? STANDARD_LOOK[s.code]?.label ?? s.code }))
  return list
    .filter(v => !v.own && v.code)
    .map(v => ({ value: v.code!, label: v.name || STANDARD_VALUES[v.code!]?.label || v.code! }))
}

type Props = { logistics: KeptStatus[]; events: EventCode[] }
export default function StatusValues({ logistics, events }: Props) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [area, setArea] = useState('COMMERCIAL')
  const [all, setAll] = useState<StatusValue[] | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const answer = await statusValues(supabase)
    setWhy(unread(answer))
    if (!answer.error) setAll(rowsOf<StatusValue>(answer.data))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  if (!all) return why ? <NoAnswer why={why} again={load} /> : null

  const mine = all.filter(v => v.area === area)
  const change = (next: StatusValue[]) => setAll([...all.filter(v => v.area !== area), ...next])
  const places = placesOf(area, mine, logistics)
  const choices = events.map(e => ({ value: e.code, label: e.name }))
  async function save() {
    setBusy(true)
    const { data, error } = await saveStatusValues(supabase, area, valuesToKeep(mine))
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    // what is typed in another area and not saved yet stays
    setAll(now => [
      ...(now ?? []).filter(v => v.area !== area),
      ...rowsOf<StatusValue>(data).filter(v => v.area === area),
    ])
    flash('Saved')
  }
  return (
    <section aria-label="THE EIGHT STATUSES" style={{ borderTop: line }}>
      <div style={{ ...small, padding: '14px 20px' }}>
        A shipment shows eight statuses side by side in its OVERVIEW. Each follows from what people record. Here you
        rename them and add statuses of your own. An own status shows while the shipment stands at its place and its
        event is recorded. An own logistics status shows on My MAP too, with the status of the app below it.
      </div>
      <div style={{ padding: '0 20px 14px', maxWidth: 300 }}>
        <Field label="STATUS">
          <Select
            value={area}
            options={Object.entries(AREAS).map(([value, label]) => ({ value, label }))}
            onChange={setArea}
          />
        </Field>
      </div>
      {mine.map((v, i) => (
        <ValueRow
          key={v.code ?? `new-${i}`}
          {...{ v, places, events: choices }}
          set={part => change(mine.map(x => (x === v ? { ...x, ...part } : x)))}
          remove={() => change(mine.filter(x => x !== v))}
        />
      ))}
      <div style={{ ...row, borderTop: line, padding: '14px 20px' }}>
        <Btn onClick={save} disabled={busy || incomplete(mine)}>
          SAVE THESE STATUSES
        </Btn>
        <Btn variant="ghost" disabled={busy} onClick={() => change([...mine, newValue(area)])}>
          + ADD A STATUS
        </Btn>
      </div>
      {node}
    </section>
  )
}
