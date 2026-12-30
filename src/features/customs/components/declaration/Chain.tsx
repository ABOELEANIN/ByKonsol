'use client'
import { useState } from 'react'
import { rowsOf } from '@/shared/lib/answers'
import { Btn, C, errMsg } from '@/shared/ui/kit'
import { Value, Word } from '@/shared/ui/register'
import { isoMinute } from '@/shared/lib/when'
import { goodsChain } from '../../data/customs'
import type { Customs } from '../../hooks/useCustoms'
import { qty } from '../../lib/customs'
import type { ChainRow } from '../../lib/sources'

const KIND: Record<string, string> = {
  FILED: 'Filed',
  CHANGED: 'Changed',
  FREED: 'Free again',
  BACKFILL: 'Linked from earlier records',
}
const parts = (all: (string | number | null | undefined | false)[]) => all.filter(Boolean).join(' · ')

function Step({ word, value }: { word: string; value: string }) {
  if (!value) return null
  return (
    <span>
      <span style={{ color: C.faint }}>
        <Word>{word}</Word>
      </span>{' '}
      <Value>{value}</Value>
    </span>
  )
}

function Way({ r }: { r: ChainRow }) {
  return (
    <div style={{ padding: '6px 0', borderBottom: `1px solid ${C.border}`, fontSize: 12, color: C.sec }}>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        <Step word="Order" value={r.order_no ? `${r.order_no} / ${r.order_line} · v${r.version}` : ''} />
        <Step word="Shipment" value={parts([r.shipment, r.on_shipment !== null && `${qty(r.on_shipment)} ${r.uom}`])} />
        <Step word="Refused goods" value={parts([r.case_no, r.permission])} />
        <Step
          word="Declaration"
          value={parts([
            `${r.declaration_no ?? '—'} / ${r.declaration_line}`,
            `${qty(r.declared)} ${r.declared_uom ?? ''}`,
          ])}
        />
        <Step word="Conversion" value={r.factor === 1 ? '' : `× ${r.factor} = ${qty(r.quantity)} ${r.uom}`} />
        <Step word="Lots" value={(r.lots ?? []).map(z => `${z.lot_no} · ${qty(z.qty)}`).join(', ')} />
      </div>
      {(r.history ?? []).map(h => (
        <div key={h.at + h.kind} style={{ color: C.faint }}>
          <Word>{KIND[h.kind] ?? h.kind}</Word>{' '}
          <Value>{parts([`${qty(h.before)} → ${qty(h.after)}`, isoMinute(h.at), h.by])}</Value>
        </div>
      ))}
    </div>
  )
}

/** The whole way of the goods of one stored line: order, shipment, declaration, lot, and every change of the filed quantity */
export function Chain({ m, line }: { m: Customs; line: string }) {
  const [rows, setRows] = useState<ChainRow[] | null>(null)
  async function show() {
    const { data, error } = await goodsChain(m.supabase, { p: { declaration_line_id: line } })
    if (error) return m.flash(errMsg(error), false)
    setRows(rowsOf<ChainRow>(data))
  }
  if (!rows)
    return (
      <Btn small variant="ghost" onClick={() => void show()}>
        SHOW THE WHOLE WAY
      </Btn>
    )
  return rows.length ? rows.map((r, n) => <Way key={n} r={r} />) : <Word>Nothing is linked to this line yet.</Word>
}
