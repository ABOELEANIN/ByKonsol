import { useState } from 'react'
import { Btn, C, Field, Input, Td } from '@/shared/ui/kit'
import { Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAuthorities'
import {
  dayFields,
  DAYS,
  daysOf,
  type Flow,
  type FlowLine,
  isOver,
  nextOf,
  PAPERS,
  type Step,
} from '../lib/authorities'
import { FormWindow, Goods, Quantity, Small, StatusBadge } from './parts'

const red = { color: C.red, fontSize: 12 }
function LineRow({ l, numbers }: { l: FlowLine; numbers?: () => void }) {
  return (
    <tr>
      <Td>
        <Goods item={l.item} name={l.name} />
        {l.missing.map(p => (
          <div key={p} style={red}>
            <Word>{PAPERS[p]}</Word>
          </div>
        ))}
        {l.on_invoice === false && (
          <div style={red}>
            <Word>The invoice does not show the model name as it was approved</Word>
          </div>
        )}
      </Td>
      <Td>
        <Value>{l.hs}</Value>
      </Td>
      <Quantity n={l.quantity} uom={l.uom} />
      <Td>
        {l.wants_numbers && (
          <>
            <Value>{`${l.numbers} / ${l.quantity}`}</Value> {numbers && <Small press={numbers}>IMEI NUMBERS</Small>}
          </>
        )}
      </Td>
    </tr>
  )
}

const said = (s: Step) => [s.reference, s.paper, s.laboratory, s.place, s.samples].filter(x => x !== null).join(' · ')
function StepRow({ s, f, m }: { s: Step; f: Flow; m: Loaded }) {
  const status = m.home.authorities.find(a => a.code === f.authority)?.statuses.find(x => x.code === s.status)
  return (
    <tr style={s.back_why ? { opacity: 0.6 } : undefined}>
      <Td style={nowrap}>
        <Value>{s.on}</Value>
      </Td>
      <Td>
        <StatusBadge status={s.status} name={status?.name ?? null} color={status?.color ?? null} />
      </Td>
      <Td>
        <Value>{said(s)}</Value>
      </Td>
      <Td>
        <Typed>{s.note}</Typed>
        {s.back_why && (
          <div style={{ fontSize: 12 }}>
            <Word>Taken back</Word>: <Typed>{s.back_why}</Typed>
          </div>
        )}
      </Td>
      <Td>
        <Value>{s.by}</Value>
      </Td>
    </tr>
  )
}

function TakeBack({ f, m }: { f: Flow; m: Loaded }) {
  const [note, setNote] = useState('')
  const last = f.steps.findLast(s => !s.back_why)
  if (f.meaning === 'START' || !last) return null
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
      <Field label="WHY THE LAST STATUS IS WRONG">
        <Input value={note} maxLength={1000} onChange={e => setNote(e.target.value)} />
      </Field>
      <Btn
        variant="ghost"
        disabled={m.busy || !note.trim()}
        onClick={() => void m.takeBack(last.id, note).then(ok => ok && setNote(''))}
      >
        TAKE BACK THE LAST STATUS
      </Btn>
    </div>
  )
}

/** One flow: its goods, every status with its paper, and what comes next */
export function FlowView({ f, m }: { f: Flow; m: Loaded }) {
  const may = m.home.may
  const next = may ? nextOf(f, m.home.authorities) : []
  const numbers = (l: FlowLine) =>
    may && !isOver(f.meaning)
      ? () =>
          void m.openUnits({
            ...{ flow: f.id, line: l.id, model: l.model ?? '', most: l.quantity },
            name: l.item ?? l.name ?? '',
          })
      : undefined
  return (
    <FormWindow title={`${f.authority} · ${f.shipment}`} busy={m.busy} close={() => m.show('')}>
      <div style={{ display: 'grid', gap: 16 }}>
        <div>
          <StatusBadge {...f} />
        </div>
        {f.custody && !isOver(f.meaning) && (
          <Hint>These goods are under custody. They cannot be used, sold or moved before the result.</Hint>
        )}
        {f.days.map(d => (
          <div key={d.kind} style={{ color: C.amber, fontSize: 13 }}>
            <Value>{d.due}</Value> <Word>{DAYS[d.kind]}</Word>
          </div>
        ))}
        <Table heads={['GOODS', 'HS CODE', 'QUANTITY', 'DEVICES']}>
          {f.lines.map(l => (
            <LineRow key={l.id} l={l} numbers={numbers(l)} />
          ))}
        </Table>
        <Table heads={['DAY', 'STATUS', 'PAPERS', 'NOTE', 'BY']}>
          {f.steps.map(s => (
            <StepRow key={s.id} s={s} f={f} m={m} />
          ))}
        </Table>
        {may && (
          <>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {next.length > 0 && (
                <Btn onClick={() => m.step.open({ case: f.id, status: '', on: '', key: crypto.randomUUID() })}>
                  NEXT STATUS
                </Btn>
              )}
              {dayFields(f).length > 0 && (
                <Btn variant="ghost" onClick={() => m.days.open(daysOf(f))}>
                  DAYS
                </Btn>
              )}
            </div>
            <TakeBack f={f} m={m} />
          </>
        )}
      </div>
    </FormWindow>
  )
}
