import { Fields, type Values } from '@/features/customs/fields'
import { Field, Input, Select, Td, TextArea } from '@/shared/ui/kit'
import { Hint, Table, Value } from '@/shared/ui/register'
import type { Loaded, Units } from '../hooks/useAuthorities'
import {
  dayFields,
  exemptFields,
  type Flow,
  lookOf,
  nextOf,
  RULE_FIELDS,
  scopeFields,
  type Start,
  stepFields,
} from '../lib/authorities'
import { FormWindow, Goods, Quantity } from './parts'

const gap = { display: 'grid', gap: 14 }

function StartWindow({ s, m }: { s: Start; m: Loaded }) {
  const set = (line: string, quantity: string) =>
    m.start.change(x => ({ ...x, quantities: { ...x.quantities, [line]: quantity } }))
  return (
    <FormWindow
      title={`${s.authority} · ${s.rows[0].shipment}`}
      busy={m.busy}
      close={m.start.close}
      save={() => void m.saveStart(s)}
    >
      <div style={gap}>
        <Hint>Enter less when the authority looks at a part of the goods only. Empty: not in this flow.</Hint>
        <Table heads={['GOODS', 'REMAINING', 'IN THIS FLOW']}>
          {s.rows.map(r => (
            <tr key={r.line_id}>
              <Td>
                <Goods item={r.item} name={r.name} />
              </Td>
              <Quantity n={r.left_over} uom={r.uom} />
              <Td>
                <Input
                  type="number"
                  step="any"
                  aria-label="IN THIS FLOW"
                  value={s.quantities[r.line_id] ?? ''}
                  onChange={e => set(r.line_id, e.target.value)}
                />
              </Td>
            </tr>
          ))}
        </Table>
      </div>
    </FormWindow>
  )
}

function StepWindow({ v, f, m }: { v: Values; f: Flow; m: Loaded }) {
  const next = nextOf(f, m.home.authorities)
  const set = (part: Values) => m.step.change(x => ({ ...x, ...part }))
  const options = next.map(s => ({ value: s.code, label: lookOf({ ...s, status: s.code }).label }))
  return (
    <FormWindow title="NEXT STATUS" busy={m.busy} close={m.step.close} save={() => void m.saveStep(v)}>
      <div style={gap}>
        <Field label="STATUS" required>
          <Select value={v.status} onChange={status => set({ status })} options={options} placeholder="— select —" />
        </Field>
        <Fields specs={stepFields(next.find(s => s.code === v.status))} values={v} set={set} />
      </div>
    </FormWindow>
  )
}

function UnitsWindow({ u, m }: { u: Units; m: Loaded }) {
  const list = u.numbers.split(/\D+/).filter(Boolean)
  return (
    <FormWindow title="IMEI NUMBERS" busy={m.busy} close={m.units.close} save={() => void m.saveUnits(u)}>
      <div style={gap}>
        <Hint>
          Paste the 15-digit numbers of the devices, one on each line. Then download the list for the authority.
        </Hint>
        <Field label="IMEI NUMBERS" required>
          <TextArea
            rows={8}
            value={u.numbers}
            onChange={e => m.units.change(x => ({ ...x, numbers: e.target.value }))}
          />
        </Field>
        <div style={{ fontSize: 13 }}>
          <Value>{`${list.length} / ${u.most}`}</Value>
        </div>
        {list.length > 0 && (
          <Table list="imei-numbers" file={`IMEI_${u.model || u.name}`} heads={['GOODS', 'MODEL', 'IMEI NUMBER']}>
            {list.map((n, i) => (
              <tr key={`${n}-${i}`}>
                <Td>
                  <Value>{u.name}</Value>
                </Td>
                <Td>
                  <Value>{u.model}</Value>
                </Td>
                <Td>
                  <Value>{n}</Value>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    </FormWindow>
  )
}

type Form = { title: string; w: Loaded['exempt']; save: (v: Values) => unknown; busy: boolean }
type Specs = Parameters<typeof Fields>[0]['specs']
function PlainWindow({ title, w, save, busy, specs }: Form & { specs: Specs }) {
  const v = w.row
  if (!v) return null
  return (
    <FormWindow title={title} busy={busy} close={w.close} save={() => save(v)}>
      <Fields specs={specs} values={v} set={part => w.change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}

/** Every window that changes something */
export function Windows({ m }: { m: Loaded }) {
  const { authorities } = m.home
  const { start, step, units, days, exempt, code, rule, busy } = m
  return (
    <>
      {start.row && <StartWindow s={start.row} m={m} />}
      {step.row && m.at && <StepWindow v={step.row} f={m.at} m={m} />}
      {units.row && <UnitsWindow u={units.row} m={m} />}
      {m.at && <PlainWindow title="DAYS" w={days} save={m.saveDays} busy={busy} specs={dayFields(m.at)} />}
      <PlainWindow
        {...{ title: 'GOODS THAT NEED NO INSPECTION', w: exempt, save: m.saveExempt, busy }}
        specs={exemptFields(authorities)}
      />
      <PlainWindow
        {...{ title: 'HS CODE OF AN AUTHORITY', w: code, save: m.saveCode, busy }}
        specs={scopeFields(authorities)}
      />
      <PlainWindow {...{ title: 'LAST DAYS', w: rule, save: m.saveRule, busy }} specs={RULE_FIELDS} />
    </>
  )
}
