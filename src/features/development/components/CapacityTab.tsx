import { useEffect, useState } from 'react'
import { Fields } from '@/features/customs/fields'
import { Num, NumberField, qty } from '@/features/industrial/parts'
import { recordOf } from '@/shared/lib/answers'
import { todayIso } from '@/shared/lib/format'
import { Calculation } from '@/shared/ui/Calculation'
import { Badge, Btn, C, Empty, errMsg, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, Table, Value } from '@/shared/ui/register'
import { capacity } from '../data/ida'
import type { Ida, Loaded } from '../hooks/useIda'
import { capacityFields } from '../lib/forms'
import type { Capacity } from '../lib/ida'
import { lineSteps } from '../lib/steps'
import { FormWindow } from './parts'

/** The capacity of one year, asked again when the year changes or something was saved */
function useCapacity(m: Loaded, year: number) {
  const [answer, setAnswer] = useState<{ all: Capacity | null; why: string }>({ all: null, why: '' })
  const { db, home } = m
  const [turn, again] = useState(0)
  useEffect(() => {
    if (year < 2000 || year > 2100) return
    let late = false
    void capacity(db, year).then(({ data, error }) => {
      if (!late) setAnswer(a => (error ? { ...a, why: errMsg(error) } : { all: recordOf<Capacity>(data), why: '' }))
    })
    return () => {
      late = true
    }
  }, [db, home, year, turn])
  return { ...answer, again: () => again(n => n + 1) }
}

function ProductRows({ all }: { all: Capacity }) {
  if (!all.products.length) return <Empty>No registered products yet.</Empty>
  return (
    <Table list="capacity-of-products" heads={['PRODUCT', 'UNIT', 'LICENSED', 'REGISTERED', 'PLANNED', 'ACTUAL', '']}>
      {all.products.map(p => (
        <tr key={p.id}>
          <Td style={{ color: C.text }}>
            <Value>
              {p.product_no} · {p.name}
            </Value>
          </Td>
          <Td>
            <Value>{p.uom}</Value>
          </Td>
          <Num n={p.licensed} />
          <Num n={p.registered} />
          <Num n={p.planned} />
          <Num n={p.actual} />
          <Td>{p.over && <Badge color={C.red}>Over what is licensed or registered</Badge>}</Td>
        </tr>
      ))}
    </Table>
  )
}

function LineRows({ all }: { all: Capacity }) {
  if (!all.lines.length) return <Empty>No capacity of a line for this year yet.</Empty>
  const heads = ['LINE', 'PRODUCT', 'INSTALLED', 'DESIGNED', 'PRACTICAL', 'PLANNED', 'LINE IN USE', 'STILL FREE', '']
  return (
    <Table heads={heads}>
      {all.lines.map(l => (
        <tr key={`${l.line_id}|${l.product_id}`}>
          <Td style={{ color: C.text }}>
            <Value>
              {l.line_no} · {l.name}
            </Value>
            {l.shared && (
              <div>
                <Badge color={C.amber}>Shared</Badge>
              </div>
            )}
          </Td>
          <Td>
            <Value>
              {l.product_no} · {l.product} ({l.uom})
            </Value>
          </Td>
          <Num n={l.installed} />
          <Num n={l.designed} />
          <Num n={l.practical} />
          <Num n={l.planned} />
          <Td style={{ textAlign: 'end', color: (l.used_pct ?? 0) > 100 ? C.red : undefined }}>
            <Value>{l.used_pct === null ? '—' : `${qty(l.used_pct)} %`}</Value>
          </Td>
          <Num n={l.available} />
          <Td>
            <Calculation steps={lineSteps(l, all.lines)} />
          </Td>
        </tr>
      ))}
    </Table>
  )
}

/** Licensed, registered, installed, designed, practical, planned, actual and free capacity, each a value of its own */
export function CapacityTab({ m }: { m: Loaded }) {
  const [year, setYear] = useState(todayIso().slice(0, 4))
  const { all, why, again } = useCapacity(m, Number(year))
  return (
    <>
      <div style={{ maxWidth: 200, marginBottom: 12 }}>
        <NumberField label="YEAR" value={year} set={setYear} />
      </div>
      <Card
        title="CAPACITY OF PRODUCTS"
        right={
          <Btn small onClick={() => m.capacity.open({ kind: 'PRACTICAL', year })}>
            + SET CAPACITY
          </Btn>
        }
      >
        <NoAnswer why={all ? why : ''} again={again} />
        {all ? <ProductRows all={all} /> : <Waiting why={why} again={again} />}
      </Card>
      <div style={{ height: 14 }} />
      <Card title="CAPACITY OF PRODUCTION LINES">
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            Products on a shared line share its time: their capacities are never added up. What is still free can go to
            one of them, not to each.
          </Hint>
        </div>
        {all && <LineRows all={all} />}
      </Card>
    </>
  )
}

export function CapacityForm({ m }: { m: Ida & Loaded }) {
  const f = m.capacity.row
  if (!f) return null
  const products = m.home.products.map(p => ({ value: p.id, label: `${p.product_no} · ${p.name} (${p.uom})` }))
  const lines = m.home.lines.map(l => ({ value: l.id, label: `${l.line_no} · ${l.name}` }))
  return (
    <FormWindow title="CAPACITY" busy={m.busy} close={m.capacity.close} save={() => m.saveCapacity(f)}>
      <Fields
        specs={capacityFields(products, lines)}
        values={f}
        set={part => m.capacity.change(x => ({ ...x, ...part }))}
      />
      <Hint>A capacity holds until a later year has another one. A plan counts for its own year only.</Hint>
    </FormWindow>
  )
}
