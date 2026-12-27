'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { Badge, C, Empty, Td, Th, exo, mono } from '@/shared/ui/kit'
import { type Row, dt, nameOf, qty } from '../../../lib/custody'
import { Heading, allocTable, linesTable, monoTd, note, numTd, tr } from '../custody-tables'
import { pressRow } from '@/shared/ui/press'

/** The answer of PREVIEW and SAVE. */
export function ExportResult({ res }: { res: Row }) {
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 6 }}>
        {res.committed ? `SAVED AS #${res.consumption_id}` : 'PREVIEW'} · {res.item_code} · {qty(res.qty)} {res.uom} ·
        RECIPE {res.recipe_id} V{res.recipe_version}
        {res.approval_id ? ` · CUSTOMS NORM ${res.approval_id}` : ' · ENGINEERING RECIPE'}
      </div>
      <Heading top={10}>TOTALS PER INPUT</Heading>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['GOODS/SERVICE', 'UNIT', 'TREATMENT'].map(h => (
                <Th key={h}>{h}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(res.totals_by_item || {}).map(([code, t]) => {
              const { uom, ...rest } = t
              return (
                <tr key={code}>
                  <Td style={monoTd}>{code}</Td>
                  <Td style={monoTd}>{uom}</Td>
                  <Td>{tr(rest as Row['treatment'])}</Td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Heading>LOTS TAKEN FROM CUSTODY</Heading>
      {allocTable(res.allocations || [])}
      <Missing rows={res.not_in_custody || []} />
      <Heading>ALL LEVELS</Heading>
      {linesTable(res.lines || [], true)}
    </div>
  )
}

/** What no lot has; for a sales order also that stock was left alone */
function Missing({ rows }: { rows: Row[] }) {
  if (!rows.length) return null
  return (
    <>
      <Heading>NOT IN CUSTODY</Heading>
      {note(rows.map(n => `${n.item_code}: ${qty(n.qty_not_in_custody)}`).join(' · '))}
      {rows.some(n => n.for_order) &&
        note('The material bought for this sales order is not enough. Stock was not touched.')}
    </>
  )
}

export function SavedExports({ m }: { m: CustodyM }) {
  const { homeV, openView } = m
  return (
    <>
      <Heading top={24}>SAVED EXPORT CONSUMPTIONS</Heading>
      {(homeV.consumptions || []).length === 0 ? (
        <Empty>NONE SAVED YET</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['#', 'GOODS/SERVICE', 'LOT', 'QTY', 'DATE', 'SCHEMES', 'LINES', 'STATUS'].map(h => (
                  <Th key={h}>{h}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(homeV.consumptions || []).map((c: Row) => (
                <tr
                  key={c.consumption_id}
                  {...pressRow(() => openView(Number(c.consumption_id)))}
                  style={{ cursor: 'pointer' }}
                >
                  <Td style={monoTd}>{c.consumption_id}</Td>
                  <Td>
                    <div style={monoTd}>{c.output_item}</div>
                    <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{nameOf(c)}</div>
                  </Td>
                  <Td style={monoTd}>{c.output_lot || ''}</Td>
                  <Td style={numTd}>
                    {qty(c.qty)} {c.uom}
                  </Td>
                  <Td>{dt(c.as_of)}</Td>
                  <Td style={monoTd}>{(c.scheme_codes || []).join(', ')}</Td>
                  <Td style={numTd}>{String(c.lines ?? '') /* a count in this list */}</Td>
                  <Td>
                    {c.kind === 'REVERSAL' ? (
                      <Badge color={C.muted}>{`REVERSAL OF #${c.reverses_id}`}</Badge>
                    ) : c.reversed ? (
                      <Badge color={C.muted}>REVERSED</Badge>
                    ) : (
                      <Badge color="#22C55E">ACTIVE</Badge>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
