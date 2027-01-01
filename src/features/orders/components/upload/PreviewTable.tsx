'use client'
import { incotermOptions } from '@/shared/lib/incotermOptions'
import { C, exo, mono, Select } from '@/shared/ui/kit'
import { BILLING } from '../../lib/billing'
import { isReady, type Preview } from '../../lib/importRules'
import { draftTotalOf } from '../../lib/orderRules'
import type { ParsedOrder } from '../../lib/ordersExcel'
import { money } from '../../lib/ordersShared'
import { GoodsCell } from '../GoodsCell'
import { cellIn, num, td, th } from '../orderStyles'
import type { OrdersM } from '../useOrders'

const COLS = ['ORDER NO', 'DATE', 'EXTERNAL ORGANIZATION', 'TAX ID', 'INCOTERM', 'GOODS & SERVICES', 'TOTAL', 'CHECK']
const SHOWN = 200
type Patch = Parameters<OrdersM['editPreview']>[1]

type Edit = (patch: Patch) => void
const isPartyOf = (o: ParsedOrder) => (x: OrdersM['parties'][number]) =>
  (!!o.partner_key && x.key === o.partner_key) || (!!o.stakeholder_id && x.id === o.stakeholder_id)

/** Somebody else on the bill: one of the list, or a new one that the import adds */
function Billed({ m, o: { billing } }: { m: OrdersM; o: ParsedOrder }) {
  if (!billing) return null
  const known = m.parties.find(x => (!!billing.key && x.key === billing.key) || (!!billing.id && x.id === billing.id))
  return (
    <div style={{ fontSize: 12, color: C.sec, marginTop: 4 }}>
      <span>{BILLING[m.kind].said}</span>{' '}
      <span translate="no">{[known?.name ?? billing.name, billing.country].filter(Boolean).join(' · ')}</span>
      {!known && (
        <div style={{ fontFamily: mono, fontSize: 11, color: C.amber }}>
          NEW{m.isManager ? '' : ' · NEEDS APPROVAL'}
        </div>
      )}
    </div>
  )
}

/** The organization as it is known, or what is typed for a new one */
function PartyCells({ m, o, edit }: { m: OrdersM; o: ParsedOrder; edit: Edit }) {
  const p = m.parties.find(isPartyOf(o))
  if (p)
    return (
      <>
        <td style={td}>
          <span style={{ color: C.text }}>{p.name}</span>
          <Billed m={m} o={o} />
        </td>
        <td style={td}>
          <span style={{ fontFamily: mono, fontSize: 13 }}>{p.tax_id}</span>
        </td>
      </>
    )
  const { name = '', tax_id = '' } = o.stakeholder || {}
  return (
    <>
      <td style={td}>
        <input
          aria-label="External organization name"
          value={name}
          onChange={({ target: { value } }) =>
            edit(x => ({ stakeholder: { ...(x.stakeholder || { tax_id: '', country: 'EG' }), name: value } }))
          }
          style={{ ...cellIn, minWidth: 160 }}
        />
        <div style={{ fontFamily: mono, fontSize: 11, color: C.amber, marginTop: 3 }}>
          NEW{m.isManager ? '' : ' · NEEDS APPROVAL'}
        </div>
        <Billed m={m} o={o} />
      </td>
      <td style={td}>
        <input
          aria-label="External organization tax ID"
          placeholder="Empty = temporary ID"
          value={tax_id}
          onChange={({ target: { value } }) =>
            edit(x => ({ stakeholder: { ...(x.stakeholder || { name: '', country: 'EG' }), tax_id: value } }))
          }
          style={{ ...cellIn, minWidth: 140 }}
        />
        {!tax_id && (
          <div style={{ fontFamily: mono, fontSize: 11, color: C.purple, marginTop: 3 }}>TEMP ID UNTIL VERIFIED</div>
        )}
      </td>
    </>
  )
}

function PreviewRow({ m, o }: { m: OrdersM; o: ParsedOrder }) {
  const { incoterms } = m
  const ok = isReady(o)
  const edit = (patch: Patch) => m.editPreview(o.row, patch)
  return (
    <tr style={{ background: ok ? undefined : 'rgba(239,68,68,0.04)' }}>
      <td style={td}>
        <input
          aria-label="Order number"
          value={o.order_no}
          onChange={e => edit({ order_no: e.target.value })}
          style={{ ...cellIn, minWidth: 120 }}
        />
      </td>
      <td style={td}>
        <input
          aria-label="Order date"
          type="date"
          value={o.order_date}
          onChange={e => edit({ order_date: e.target.value })}
          style={{ ...cellIn, minWidth: 130 }}
        />
      </td>
      <PartyCells m={m} o={o} edit={edit} />
      <td style={td}>
        <Select
          aria-label="Incoterm"
          value={o.incoterm}
          onChange={v => edit({ incoterm: v })}
          style={{ ...cellIn, minWidth: 180 }}
          placeholder="—"
          options={incotermOptions(incoterms)}
        />
      </td>
      <GoodsCell lines={o.lines} />
      <td style={{ ...td, ...num }}>
        {money(draftTotalOf(o))}
        {o.currency ? ` ${o.currency}` : ''}
      </td>
      <td style={{ ...td, color: ok ? C.green : C.red, fontSize: 13, maxWidth: 260 }}>
        {ok ? 'Ready' : o.problems.map(x => <div key={x}>{x}</div>)}
      </td>
    </tr>
  )
}

/** The orders of the file, the first 200 of them; the header values can be corrected here */
export function PreviewTable({ m, preview }: { m: OrdersM; preview: Preview }) {
  const rows = preview.orders.filter(o => !m.onlyProblems || !isReady(o))
  return (
    <>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 980 }}>
          <thead>
            <tr>
              {COLS.map(h => (
                <th key={h} style={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, SHOWN).map(o => (
              <PreviewRow key={o.row} m={m} o={o} />
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > SHOWN && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
          Showing the first 200 orders. All {rows.length.toLocaleString()} are included when you import.
        </div>
      )}
    </>
  )
}
