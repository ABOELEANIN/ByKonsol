import { useState } from 'react'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint, Tick, Value, Word } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import { bookedAs, labelIn, money, STAGES, type Boxes, type Home } from '../lib/landed'

function Booked({ b }: { b: NonNullable<Boxes['booked']> }) {
  return (
    <div style={{ color: b.current ? C.sec : C.orange, fontSize: 13, marginBottom: 10 }}>
      <Word>In the landed cost:</Word> <Value>{money(b.amount)}</Value> · <Word>{labelIn(STAGES, b.stage)}</Word>
      {!b.current && (
        <div>
          <Word>The days have changed since. Update the cost.</Word>
        </div>
      )}
    </div>
  )
}

function Consignments({ list, refs, setRefs }: { list: string[]; refs: string[]; setRefs: (r: string[]) => void }) {
  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 10 }}>
      {list.map(c => (
        <Tick key={c} on={refs.includes(c)} set={on => setRefs(on ? [...refs, c] : refs.filter(r => r !== c))}>
          {c}
        </Tick>
      ))}
    </div>
  )
}

/** The days of the containers as a cost of the consignments they brought */
export function DaysCost({ m, home, at }: { m: Landed; home: Home; at: Boxes }) {
  const [code, setCode] = useState(bookedAs(at).code)
  const [refs, setRefs] = useState(bookedAs(at).refs)
  const [rate, setRate] = useState('')
  const foreign = at.totals.length === 1 && at.totals[0].currency !== home.currency
  // the newest consignments, and the ones that carry it already
  const list = home.consignments.filter((c, i) => i < 12 || refs.includes(c.consignment))
  return (
    <div style={{ padding: '12px 16px', borderTop: `1px solid ${C.border}` }}>
      {at.booked && <Booked b={at.booked} />}
      <div style={grid}>
        <Field label="KIND OF COST" required>
          <Select
            value={code}
            placeholder="Choose a kind of cost"
            onChange={setCode}
            options={home.types.map(k => ({ value: k.charge_code, label: `${k.charge_code} · ${k.name}` }))}
          />
        </Field>
        {foreign && (
          <Field label="EXCHANGE RATE">
            <Input type="number" min={0} step="any" value={rate} onChange={e => setRate(e.target.value)} />
          </Field>
        )}
      </div>
      <Consignments list={list.map(c => c.consignment)} refs={refs} setRefs={setRefs} />
      <Btn small disabled={!home.on || m.busy || !code || !refs.length} onClick={() => m.saveDays(code, refs, rate)}>
        {at.booked ? 'UPDATE COST' : 'ADD AS COST'}
      </Btn>
      <div style={{ marginTop: 8 }}>
        <Hint>
          While a container is out the amount is owed and grows; press UPDATE COST to count again. When the last
          container is back, saving its day makes the cost final.
        </Hint>
      </div>
    </div>
  )
}
