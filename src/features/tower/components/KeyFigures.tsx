import Link from '@/shared/lib/nav'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf } from '@/shared/lib/answers'
import { todayIso } from '@/shared/lib/format'
import { C, errMsg, Field, Input } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Hint, Value, Word } from '@/shared/ui/register'
import { keyFigures } from '../data/tower'
import { FIGURES, type KeyFigure, unknownOf, valuesOf } from '../lib/figures'

function Tile({ spec, rows }: { spec: (typeof FIGURES)[number]; rows: KeyFigure[] }) {
  const values = valuesOf(spec, rows)
  const unknown = unknownOf(spec, rows)
  return (
    <li
      style={{
        ...{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '12px 14px', background: C.bg },
        ...{ display: 'flex', flexDirection: 'column', gap: 6 },
      }}
    >
      <Link href={spec.page} style={{ color: C.blue }}>
        {spec.name}
      </Link>
      {values.length ? (
        values.map(v => (
          <div key={v.unit} style={{ color: C.text, fontSize: 22 }}>
            <Value>{v.value}</Value>{' '}
            <span style={{ fontSize: 13, color: C.sec }}>
              <Word>{v.unit}</Word>
            </span>
          </div>
        ))
      ) : (
        <div style={{ color: C.faint }}>Not available yet</div>
      )}
      {unknown > 0 && <div style={{ color: C.amber, fontSize: 12 }}>{`${unknown} without an amount`}</div>}
      <div style={{ color: C.faint, fontSize: 12, marginTop: 'auto' }}>
        <Word>{spec.note}</Word>
      </div>
    </li>
  )
}
function Tiles({ title, period, rows }: { title: string; period: boolean; rows: KeyFigure[] }) {
  return (
    <section style={{ marginTop: 18 }}>
      <h2 style={{ fontSize: 13, color: C.sec, margin: '0 0 10px' }}>{title}</h2>
      <ul
        style={{
          ...{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 },
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))',
        }}
      >
        {FIGURES.filter(s => !!s.period === period).map(s => (
          <Tile key={s.kind} spec={s} rows={rows} />
        ))}
      </ul>
    </section>
  )
}

/** KEY FIGURES: how it is now, and what happened between two days */
export function KeyFigures() {
  const db = useMemo(() => createClient(), [])
  const [from, setFrom] = useState(() => `${todayIso().slice(0, 4)}-01-01`)
  const [to, setTo] = useState(() => todayIso())
  const [rows, setRows] = useState<KeyFigure[] | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    if (!from || !to) return
    const { data, error } = await keyFigures(db, from, to)
    setWhy(error ? errMsg(error) : '')
    if (!error) setRows(rowsOf<KeyFigure>(data))
  }, [db, from, to])
  useEffect(() => void load(), [load])
  if (!rows) return <Waiting why={why} again={load} />
  return (
    <>
      <NoAnswer why={why} again={load} />
      <Hint>
        Amounts are in EGP. An amount in another currency stands on its own line while no exchange rate is approved for
        it.
      </Hint>
      <Tiles title="NOW" period={false} rows={rows} />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 22 }}>
        <Field label="FIRST DAY">
          <Input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} />
        </Field>
        <Field label="LAST DAY">
          <Input type="date" value={to} min={from} onChange={e => setTo(e.target.value)} />
        </Field>
      </div>
      <Tiles title="IN THIS PERIOD" period rows={rows} />
    </>
  )
}
