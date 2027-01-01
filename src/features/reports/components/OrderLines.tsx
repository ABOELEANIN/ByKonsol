'use client'
import Link from '@/shared/lib/nav'
import { whyOf } from '@/features/shipments/goods'
import { Btn, C, Empty, Field, Input, PageHeader, Select, Td, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, grid, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import { useLines, type Lines } from '../hooks/useLines'
import { DECLARED, HELD, kindName, KINDS, PAGE, VERSIONS, type Answer, type OrderLine } from '../lib/lines'

const faint = { color: C.faint, fontSize: 12 }

function Filters({ m: { filter, set } }: { m: Lines }) {
  const text = (key: 'q' | 'shipment' | 'declaration' | 'from' | 'to', type = 'text') => (
    <Input type={type} value={filter[key]} maxLength={100} onChange={e => set({ [key]: e.target.value })} />
  )
  const choice = (key: 'kind' | 'held' | 'declared' | 'version', options: { value: string; label: string }[]) => (
    <Select value={filter[key]} onChange={v => set({ [key]: v })} placeholder="All" options={options} />
  )
  return (
    <div style={{ ...grid, padding: '12px 16px' }}>
      <Field label="ORDER OR GOODS">{text('q')}</Field>
      <Field label="SHIPMENT">{text('shipment')}</Field>
      <Field label="DECLARATION">{text('declaration')}</Field>
      <Field label="KIND">{choice('kind', KINDS)}</Field>
      <Field label="HELD">{choice('held', HELD)}</Field>
      <Field label="ON A DECLARATION">{choice('declared', DECLARED)}</Field>
      <Field label="VERSION OF THE ORDER">{choice('version', VERSIONS)}</Field>
      <Field label="SHIPMENT MADE FROM">{text('from', 'date')}</Field>
      <Field label="SHIPMENT MADE TO">{text('to', 'date')}</Field>
    </div>
  )
}

function Version({ l }: { l: OrderLine }) {
  if (!l.version) return <Word>No approved version</Word>
  return (
    <>
      <Value>{[`v${l.version}`, l.revision, l.approved_on?.slice(0, 10)].filter(Boolean).join(' · ')}</Value>
      {l.older && (
        <div style={{ color: C.orange, fontSize: 12 }}>
          <Word>Declared under an older version</Word>
        </div>
      )}
    </>
  )
}

function Row({ l }: { l: OrderLine }) {
  return (
    <tr>
      <Td style={nowrap}>
        <Value>{`${l.order_no} / ${l.line_no}`}</Value>
        <div style={faint}>{kindName(l.kind)}</div>
      </Td>
      <Td>
        <Value>{l.item_code}</Value>
        <div style={faint}>
          <Value>{l.description}</Value>
        </div>
      </Td>
      <Td>
        <Version l={l} />
      </Td>
      <Td style={nowrap}>
        <Link href={`/shipments/${l.shipment_id}`} style={{ color: C.blue }}>
          <Value>{l.shipment}</Value>
        </Link>
        <div style={faint}>
          <Value>{l.day}</Value>
        </div>
      </Td>
      <Td style={num}>
        <Value>{`${l.quantity} ${l.uom ?? ''}`}</Value>
      </Td>
      <Td style={num}>
        <Value>{l.declared}</Value>
      </Td>
      <Td style={nowrap}>
        {l.declarations.map(d => (
          <div key={`${d.id}${d.line}`}>
            <Value>{`${d.no ?? '—'} / ${d.line} · ${d.quantity}`}</Value>
          </div>
        ))}
      </Td>
      <Td style={{ color: l.why ? C.red : C.sec }}>
        <Value>{l.held}</Value>
        {l.why && <div style={{ fontSize: 12 }}>{whyOf(l.why)}</div>}
      </Td>
      <Td style={num}>
        <Value>{l.worth === null ? '—' : `${l.worth.toFixed(2)} ${l.currency ?? ''}`}</Value>
      </Td>
    </tr>
  )
}

function Sums({ a }: { a: Answer }) {
  const said: [string, string | number][] = [
    ['Lines', a.all],
    ['Held', a.held],
    ['Not on a declaration', a.not_declared],
  ]
  return (
    <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', padding: '0 16px 12px', color: C.sec, fontSize: 13 }}>
      {said.map(([label, n]) => (
        <span key={label}>
          <Word>{label}</Word>{' '}
          <b>
            <Value>{n}</Value>
          </b>
        </span>
      ))}
      {a.held_worth.map(w => (
        <span key={w.kind + w.currency}>
          <Word>{w.kind === 'PO' ? 'Worth of what is held, purchase' : 'Worth of what is held, sales'}</Word>{' '}
          <b>
            <Value>{`${w.amount.toFixed(2)} ${w.currency}`}</Value>
          </b>
        </span>
      ))}
    </div>
  )
}

function Pages({ m, a }: { m: Lines; a: Answer }) {
  if (a.all <= PAGE) return null
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', padding: '8px 14px' }}>
      <Btn small variant="ghost" disabled={!m.start} onClick={() => m.go(m.start - PAGE)}>
        PREVIOUS
      </Btn>
      <Value>{`${m.start + 1}–${m.start + a.rows.length} / ${a.all}`}</Value>
      <Btn small variant="ghost" disabled={m.start + PAGE >= a.all} onClick={() => m.go(m.start + PAGE)}>
        NEXT
      </Btn>
    </div>
  )
}

const HEADS = [
  ...['ORDER', 'GOODS', 'VERSION OF THE ORDER', 'SHIPMENT', 'ON THE SHIPMENT', 'DECLARED', 'DECLARATION LINES'],
  ...['HELD', 'WORTH'],
]

/** ORDER LINES: what is on its way from every approved order, what of it is declared, and what is held */
export function OrderLines() {
  const { flash, node } = useToast()
  const m = useLines(flash)
  const a = m.answer
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="REPORTS"
        title="ORDER LINES"
        sub="Every line of an approved order that is on a shipment, with the version of its order, its declarations and the quantity that is held."
      />
      {!a ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <Card
          title="ORDER LINES"
          right={
            <Btn small variant="ghost" disabled={m.busy || !a.rows.length} onClick={() => void m.file()}>
              DOWNLOAD
            </Btn>
          }
        >
          <NoAnswer why={m.why} again={m.load} />
          <Filters m={m} />
          <Sums a={a} />
          {a.rows.length ? (
            <Table heads={HEADS}>
              {a.rows.map(l => (
                <Row key={l.id} l={l} />
              ))}
            </Table>
          ) : (
            <Empty>No line fits these filters.</Empty>
          )}
          <Pages m={m} a={a} />
          <div style={{ padding: '0 16px 14px' }}>
            <Hint>Amounts are added up only within one currency. Cancelled shipments and tests are left out.</Hint>
          </div>
        </Card>
      )}
      {node}
    </div>
  )
}
