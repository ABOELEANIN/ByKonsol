'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { Badge, Btn, C, Empty, Td, Th, exo, mono } from '@/shared/ui/kit'
import { regimeWords } from '@/shared/lib/regimes'
import { type Row, dt, qty, regimeLabel } from '../../../lib/custody'
import { NoAnswer, monoTd, note, numTd } from '../custody-tables'
import { press } from '@/shared/ui/press'

/** One import declaration with its lines, their lots and the exports that used them. */
function Declaration({ m, d }: { m: CustodyM; d: Row }) {
  const { canEdit, sites } = m
  const open = (d.lines || []).some((l: Row) => !l.received && l.item_code)
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
        <span style={{ fontFamily: mono, fontSize: 13, color: C.text }}>{d.declaration_no || '—'}</span>
        <Badge color={C.blue}>{regimeWords(d.regime)}</Badge>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
          {d.status} · {dt(d.released_at)}
        </span>
        {canEdit && open && d.status === 'RELEASED' && (
          <span style={{ marginInlineStart: 'auto' }}>
            <Btn
              onClick={() =>
                m.receive.open({
                  declaration_id: d.declaration_id,
                  declaration_no: d.declaration_no,
                  site_code: sites[0]?.site_code || '',
                })
              }
            >
              RECEIVE INTO CUSTODY
            </Btn>
          </span>
        )}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {[
                'LINE',
                'GOODS/SERVICE',
                'ORIGIN',
                'IMPORTED',
                'UNIT',
                'LOT',
                'REGIME',
                'USED IN EXPORTS',
                'RELEASED',
                'BALANCE',
                'KEPT FOR ORDERS',
                'DEADLINE',
                'EXPORTS',
              ].map(h => (
                <Th key={h}>{h}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(d.lines || []).map((l: Row) => (
              <tr key={l.line_id}>
                <Td style={monoTd}>{l.line_no}</Td>
                <Td>
                  <div style={monoTd}>{l.item_code || ''}</div>
                  <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{l.description || ''}</div>
                </Td>
                <Td style={monoTd}>{originOf(l)}</Td>
                <Td style={numTd}>{qty(l.quantity)}</Td>
                <Td style={monoTd}>{l.uom || ''}</Td>
                <Td style={monoTd}>{l.received ? l.lot_no : <Badge color={C.muted}>NOT RECEIVED</Badge>}</Td>
                <Td>{l.customs_regime ? regimeLabel(l.customs_regime) : ''}</Td>
                <LotAmounts l={l} />
                <Td style={{ fontFamily: mono, fontSize: 11 }}>
                  {(l.made_for || []).map(o => (
                    <div key={`${o.order_no}/${o.line_no}`}>{`${o.order_no} / ${o.line_no}: ${qty(o.kept)}`}</div>
                  ))}
                </Td>
                <Td style={monoTd}>{dt(l.deadline)}</Td>
                <Td style={{ fontFamily: mono, fontSize: 11 }}>
                  {(l.used_by || []).map((u: Row) => (
                    <span
                      key={u.consumption_id}
                      {...press(() => m.openView(Number(u.consumption_id)))}
                      style={{
                        cursor: 'pointer',
                        textDecoration: u.reversed ? 'line-through' : 'underline',
                        marginInlineEnd: 6,
                      }}
                    >{`#${u.consumption_id} ${qty(u.qty)}`}</span>
                  ))}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** What was written off, released and is left; empty until the lot is received */
function LotAmounts({ l }: { l: Row }) {
  const amount = (n: Parameters<typeof qty>[0]) => (l.received ? qty(n) : '')
  return (
    <>
      <Td style={numTd}>{amount(l.written_off_qty)}</Td>
      <Td style={numTd}>{amount(l.released_qty)}</Td>
      <Td style={{ ...numTd, fontWeight: 600 }}>{amount(l.balance_qty)}</Td>
    </>
  )
}
const originOf = (l: Row) =>
  `${l.origin_country || ''}${l.preference && l.preference !== 'NONE' ? ` · ${l.preference}` : ''}`

/** IMPORT DECLARATIONS (ICD) */
export function DeclarationsTab({ m }: { m: CustodyM }) {
  const { icd, icdFailed } = m
  return (
    <div style={{ padding: 12 }}>
      {note(
        'Each released import customs declaration (ICD) line becomes its own custody lot (ICD no/line no) with the origin, regime, value and release date of the ICD. Every export deducts from the ICDs, nearest deadline first. Duty-paid ICDs are tracked too.',
      )}
      {note('Material bought for a sales order is used for the exports of that order first, and kept for them.')}
      <NoAnswer why={icdFailed} again={m.loadIcd} />
      {!icd ? (
        icdFailed ? null : (
          <Empty>LOADING…</Empty>
        )
      ) : (icd.icds || []).length === 0 ? (
        <Empty>NO IMPORT DECLARATIONS YET. ADD THEM ON THE CUSTOMS PAGE.</Empty>
      ) : (
        (icd.icds || []).map((d: Row) => <Declaration key={d.declaration_id} m={m} d={d} />)
      )}
    </div>
  )
}
