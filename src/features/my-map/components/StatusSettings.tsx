'use client'
// Settings > SHIPMENT STATUS SETTINGS (Portal Super Admin): name and colour of each status of My MAP, and the events that lead to it.
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { Btn, errMsg, Field, Input, Select, Switch, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import StatusValues from './StatusValues'
import { saveShipmentStatuses, shipmentEvents, shipmentStatuses } from '../data/map'
import {
  FLOWS,
  lacking,
  leadTo,
  STANDARD_LOOK,
  takeAway,
  toKeep,
  type EventCode,
  type Flow,
  type KeptStatus,
} from '../lib/statuses'

const FLOW_NAME: Record<Flow, string> = {
  import: 'IMPORT (FIN)',
  export: 'EXPORT (FOU)',
  local: 'MAINLAND (LIN, LOU)',
}
const PLANNED = 'A planned departure that has passed counts until the real one is recorded'

const line = '1px solid var(--byk-border)'
const small: CSSProperties = { fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }
const chip: CSSProperties = {
  ...{ ...small, display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--byk-text)' },
  ...{ border: line, borderRadius: 999, background: 'var(--byk-bg)', padding: '3px 10px', cursor: 'pointer' },
}

type Change = (next: (list: KeptStatus[]) => KeptStatus[]) => void
type RowProps = { s: KeptStatus; events: EventCode[]; change: Change }

/** The events that lead to the status in one flow: a press takes one away, the list adds one */
function Events({ s, flow, events, change }: RowProps & { flow: Flow }) {
  const mine = s[flow] ?? []
  const nameOf = (code: string) => events.find(e => e.code === code)?.name ?? code
  return (
    <div style={{ ...row, marginTop: 8 }}>
      <span style={{ ...small, minWidth: 150 }}>{FLOW_NAME[flow]}</span>
      {mine.map(code => (
        <button
          key={code}
          type="button"
          style={chip}
          onClick={() => change(list => takeAway(list, flow, s.code, code))}
        >
          <span>{nameOf(code)}</span>
          <span aria-hidden translate="no">
            ×
          </span>
        </button>
      ))}
      {!mine.length && <span style={small}>Switched off</span>}
      <Select
        value=""
        placeholder="+ ADD AN EVENT"
        style={{ width: 'auto', maxWidth: 220, padding: '4px 8px', fontSize: 12 }}
        options={events.filter(e => !mine.includes(e.code)).map(e => ({ value: e.code, label: e.name }))}
        onChange={code => code && change(list => leadTo(list, flow, s.code, code))}
      />
    </div>
  )
}

function StatusRow({ s, events, change }: RowProps) {
  const standard = STANDARD_LOOK[s.code]
  const set = (part: Partial<KeptStatus>) => change(list => list.map(x => (x.code === s.code ? { ...x, ...part } : x)))
  return (
    <section aria-label={standard.label} style={{ borderTop: line, padding: '14px 20px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'max-content minmax(0, 260px)', gap: 12, alignItems: 'end' }}>
        <Field label="COLOUR">
          <Input
            type="color"
            value={s.color || standard.color}
            style={{ width: 48, height: 38, padding: 2, cursor: 'pointer' }}
            onChange={e => set({ color: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="NAME">
          <Input
            value={s.name ?? ''}
            maxLength={40}
            placeholder={standard.label}
            onChange={e => set({ name: e.target.value })}
          />
        </Field>
      </div>
      {s.code === 'BOOKED' ? (
        <div style={{ ...small, marginTop: 8 }}>Every shipment starts here, until the first of the dates below.</div>
      ) : (
        FLOWS.filter(flow => s[flow]).map(flow => <Events key={flow} {...{ s, flow, events, change }} />)
      )}
      {s.code === 'IN_TRANSIT' && (
        <div style={{ ...row, marginTop: 10 }}>
          <Switch on={s.planned} onClick={() => set({ planned: !s.planned })} label={PLANNED} />
          <span style={small}>{PLANNED}</span>
        </div>
      )}
    </section>
  )
}

function Statuses() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [list, setList] = useState<KeptStatus[] | null>(null)
  const [events, setEvents] = useState<EventCode[]>([])
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [statuses, codes] = await Promise.all([shipmentStatuses(supabase), shipmentEvents(supabase)])
    const wrong = unread(statuses) || unread(codes)
    setWhy(wrong)
    if (wrong) return
    setEvents((codes.data ?? []) as EventCode[])
    setList((statuses.data ?? []) as KeptStatus[])
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  if (!list) return why ? <NoAnswer why={why} again={load} /> : null

  const lacks = lacking(list)
  async function save() {
    if (!list) return
    setBusy(true)
    const { data, error } = await saveShipmentStatuses(supabase, toKeep(list))
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    setList(rowsOf<KeptStatus>(data))
    flash('Saved')
  }
  return (
    <>
      <div style={{ ...small, padding: '12px 20px' }}>
        These statuses count for every organization. A shipment has the furthest status that one of its recorded events
        leads to. An event leads to one status only. Customs dates of an import count from its arrival. The events are
        the list EVENT CODE in Master Data.
      </div>
      {list.map(s => (
        <StatusRow key={s.code} {...{ s, events }} change={next => setList(now => now && next(now))} />
      ))}
      <div style={{ ...row, borderTop: line, padding: '14px 20px' }}>
        <Btn onClick={save} disabled={busy || !!lacks}>
          SAVE
        </Btn>
        <Btn
          variant="ghost"
          disabled={busy}
          onClick={() => setList(list.map(s => ({ ...s, name: null, color: null })))}
        >
          STANDARD NAMES AND COLOURS
        </Btn>
        {lacks && (
          <span role="alert" style={{ ...small, color: '#EF4444' }}>
            {lacks}
          </span>
        )}
      </div>
      <StatusValues logistics={list} events={events} />
      {node}
    </>
  )
}

export default function StatusSettings() {
  return (
    <SettingsCard id="shipment-status" icon="status-settings" title="SHIPMENT STATUS SETTINGS" wide>
      <Statuses />
    </SettingsCard>
  )
}
