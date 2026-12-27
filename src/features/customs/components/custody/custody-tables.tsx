'use client'
import type { ReactNode } from 'react'
import { Badge, Btn, C, Td, Th, exo, mono } from '@/shared/ui/kit'
import { Row, SUBJECT_LABEL, TR_LABEL, TR_COLOR, qty, dt, regimeLabel, nameOf } from '../../lib/custody'

function Limit({ r }: { r: Row }) {
  if (r.threshold == null) return null
  return (
    <>
      <span>{r.measure === 'MIN_PCT' ? 'AT LEAST' : 'AT MOST'}</span> {qty(r.threshold)}%
    </>
  )
}

export const numTd = { fontFamily: mono, fontSize: 12, textAlign: 'end' as const }

export const monoTd = { fontFamily: mono, fontSize: 12 }

/** The small heading above a table */
export const Heading = ({ children, top = 14 }: { children: ReactNode; top?: number }) => (
  <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: `${top}px 0 ${top > 14 ? 8 : 6}px` }}>
    {children}
  </div>
)

/** Says why there is no answer and asks again */
export const NoAnswer = ({ why, again }: { why: string; again: () => void }) =>
  why ? (
    <div role="alert" style={{ padding: '10px 0', fontFamily: exo, fontSize: 13, color: C.sec }}>
      {why}{' '}
      <Btn small variant="ghost" onClick={again}>
        TRY AGAIN
      </Btn>
    </div>
  ) : null

export const note = (t: string) => (
  <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, lineHeight: 1.6, margin: '6px 0' }}>{t}</div>
)

export const tr = (t: Row['treatment']) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
    {Object.entries(typeof t === 'object' && t ? t : {}).map(([k, v]) => (
      <Badge key={k} color={TR_COLOR[k] || C.muted}>{`${TR_LABEL[k] || k} ${qty(v)}`}</Badge>
    ))}
  </div>
)

export const rulesTable = (rows: Row[]) => (
  <div style={{ overflowX: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          {['RULE SET', 'RULE', 'GROUP', 'LIMIT', 'ACTUAL', 'RESULT'].map(h => (
            <Th key={h}>{h}</Th>
          ))}
        </tr>
      </thead>
      <tbody>
        {(rows || []).map((r: Row, i: number) => (
          <tr key={i}>
            <Td style={monoTd}>{r.rule_set === '*' ? 'ALL' : r.rule_set}</Td>
            <Td style={monoTd}>
              {r.rule_code === 'MADE_IN_REGIME' ? 'MADE IN REGIME' : r.rule_code}
              {r.provisional ? (
                <>
                  {' '}
                  <Badge color="#8844F5">PROVISIONAL</Badge>
                </>
              ) : null}
            </Td>
            <Td style={monoTd}>{r.group_code || ''}</Td>
            <Td style={numTd}>
              <Limit r={r} />
            </Td>
            <Td style={numTd}>{r.actual_pct == null ? '' : `${qty(r.actual_pct)}%`}</Td>
            <Td>
              <Badge color={r.passed ? '#22C55E' : '#EF4444'}>{r.passed ? 'PASSED' : 'FAILED'}</Badge>
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)

export const contentTable = (rows: Row[]) => (
  <div style={{ overflowX: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          {['GROUP', 'VALUE', 'SHARE'].map(h => (
            <Th key={h}>{h}</Th>
          ))}
        </tr>
      </thead>
      <tbody>
        {(rows || []).map((c: Row, i: number) => (
          <tr key={i}>
            <Td style={monoTd}>{c.group_code}</Td>
            <Td style={numTd}>{qty(c.value)}</Td>
            <Td style={numTd}>{c.pct === null ? '' : `${qty(c.pct)}%`}</Td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)

export const linesTable = (lines: Row[], withTreatment: boolean) => (
  <div style={{ overflowX: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          {[
            '#',
            'LEVEL',
            'GOODS/SERVICE',
            'ROLE',
            'NET',
            'LOSSES',
            'GROSS',
            'UNIT',
            'KG',
            ...(withTreatment ? ['TREATMENT'] : []),
          ].map(h => (
            <Th key={h}>{h}</Th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.map((l: Row) => (
          <tr key={l.line_no}>
            <Td style={monoTd}>{l.line_no}</Td>
            <Td style={monoTd}>
              {'· '.repeat(Math.max(0, (l.depth || 1) - 1))}
              {l.depth}
            </Td>
            <Td>
              <div style={monoTd}>{l.item_code}</div>
              <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{nameOf(l)}</div>
            </Td>
            <Td>
              <Badge color={l.line_role === 'INPUT' ? C.blue : C.orange}>{l.line_role}</Badge>
              {l.leaf === false && <span style={{ fontFamily: exo, fontSize: 11, color: C.faint }}> SUB-ASSEMBLY</span>}
            </Td>
            <Td style={numTd}>{qty(l.net_qty)}</Td>
            <Td style={{ fontFamily: exo, fontSize: 11 }}>
              {(l.losses || [])
                .map(
                  (x: Row) =>
                    `${SUBJECT_LABEL[x.loss_class ?? ''] || x.loss_class} ${qty(x.loss_pct)}% = ${qty(x.qty)}`,
                )
                .join(' · ')}
            </Td>
            <Td style={numTd}>{qty(l.gross_qty)}</Td>
            <Td style={monoTd}>{l.uom}</Td>
            <Td style={numTd}>{qty(l.qty_kg)}</Td>
            {withTreatment && <Td>{tr(l.treatment)}</Td>}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)

/** Says what was bought to order only where something was */
const toOrder = (rows: Row[]) => rows.some(a => a.for_order)
export const allocTable = (rows: Row[]) =>
  rows.length === 0 ? (
    note('No lot under customs custody was used.')
  ) : (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {[
              'LINE',
              'GOODS/SERVICE',
              'LOT',
              'QTY',
              ...(toOrder(rows) ? ['BOUGHT'] : []),
              'REGIME',
              'ORIGIN',
              'DEADLINE',
            ].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((a: Row, i: number) => (
            <tr key={i}>
              <Td style={monoTd}>{a.line_no}</Td>
              <Td style={monoTd}>{a.item_code}</Td>
              <Td style={monoTd}>{a.lot_no}</Td>
              <Td style={numTd}>{qty(a.qty)}</Td>
              {toOrder(rows) && <Td>{a.for_order ? 'TO ORDER' : 'TO STOCK'}</Td>}
              <Td>{regimeLabel(a.customs_regime ?? '')}</Td>
              <Td style={monoTd}>{a.origin_country || ''}</Td>
              <Td>{dt(a.deadline)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
