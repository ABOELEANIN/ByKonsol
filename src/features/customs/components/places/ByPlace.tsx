'use client'
import { useCallback, useEffect, useState } from 'react'
import { C, Empty, errMsg, Field, Input, Select, Td } from '@/shared/ui/kit'
import { grid, Hint, num, Table, Value } from '@/shared/ui/register'
import { Waiting } from '@/shared/ui/NoAnswer'
import type { Customs } from '../../hooks/useCustoms'
import { cstPlacesReport } from '../../data/customs'
import { money, REGIMES } from '../../lib/customs'
import { BY } from '../../lib/places'
import { rowsOf } from '@/shared/lib/answers'
import type { PlaceNumbers } from '../../lib/places'

const amount = (n: number | null) => (n === null ? '—' : money(n))
const days = (n: number | null) => (n === null ? '—' : String(n))

function Name({ r, by }: { r: PlaceNumbers; by: string }) {
  if (!r.key) return <span>Not filled in</span>
  if (by === 'REGIME') return <span>{REGIMES.find(x => x.value === r.key)?.label || r.key}</span>
  const place = by === 'POF' || by === 'POL' || by === 'POD'
  return <Value>{place ? `${r.key} · ${r.name || ''}` : r.name || r.key}</Value>
}

function Row({ r, by }: { r: PlaceNumbers; by: string }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Name r={r} by={by} />
      </Td>
      {[
        String(r.imports),
        String(r.exports),
        amount(r.import_value),
        amount(r.export_value),
        amount(r.duty),
        amount(r.vat),
        r.currency,
        days(r.clear_days),
        days(r.dwell_days),
      ].map((v, i) => (
        <Td key={i} style={num}>
          <Value>{v}</Value>
        </Td>
      ))}
      <Td>
        <Value>{r.costs.map(c => `${c.code} ${money(c.amount)} ${c.currency || ''}`).join(' · ') || '—'}</Value>
      </Td>
    </tr>
  )
}

/** Values, duty, VAT and days by place: filing counts at the port of filing, the days after arrival at the port of discharge */
export function ByPlace({ m }: { m: Customs }) {
  const [by, setBy] = useState('POF')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [answer, setAnswer] = useState<{ rows: PlaceNumbers[] | null; why: string }>({ rows: null, why: '' })
  const { supabase } = m
  const load = useCallback(async () => {
    const args = { p_by: by, ...(from && { p_from: from }), ...(to && { p_to: to }) }
    const { data, error } = await cstPlacesReport(supabase, args)
    setAnswer(error ? { rows: null, why: errMsg(error) } : { rows: rowsOf<PlaceNumbers>(data), why: '' })
  }, [supabase, by, from, to])
  useEffect(() => {
    load()
  }, [load])
  const lacksRate = (answer.rows || []).some(r => r.no_rate > 0)
  return (
    <div style={{ padding: 16 }}>
      <div style={grid}>
        <Field label="NUMBERS BY">
          <Select value={by} onChange={setBy} options={BY} />
        </Field>
        <Field label="FROM">
          <Input type="date" value={from} onChange={e => setFrom(e.target.value)} />
        </Field>
        <Field label="TO">
          <Input type="date" value={to} onChange={e => setTo(e.target.value)} />
        </Field>
      </div>
      <Hint>
        Days to clear count from filing to release and belong to the port of filing. Days after arrival belong to the
        port of discharge. Duty and VAT are the amounts of the declarations, also where they are estimates.
      </Hint>
      {lacksRate && <Hint>Declarations without an exchange rate are counted, but their value is left out.</Hint>}
      {!answer.rows && <Waiting why={answer.why} again={load} />}
      {answer.rows?.length === 0 && <Empty>No declarations at customs in this time.</Empty>}
      {!!answer.rows?.length && (
        <Table
          list="numbers-by-place"
          heads={[
            ...['NAME', 'IMPORTS', 'EXPORTS', 'IMPORT VALUE', 'EXPORT VALUE', 'DUTY', 'VAT'],
            ...['CURRENCY', 'DAYS TO CLEAR', 'DAYS AFTER ARRIVAL', 'COSTS OF THE SHIPMENTS'],
          ]}
        >
          {answer.rows.map((r, i) => (
            <Row key={i} r={r} by={by} />
          ))}
        </Table>
      )}
    </div>
  )
}
