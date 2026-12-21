'use client'
import { Badge, C, Td, Th, exo, mono } from '@/components/ui/kit'
import { Any, SUBJECT_LABEL, TR_LABEL, TR_COLOR, qty, dt, regimeLabel, nameOf } from './custody-shared'

export const numTd = { fontFamily: mono, fontSize: 12, textAlign: 'right' as const }

export const monoTd = { fontFamily: mono, fontSize: 12 }

export const note = (t: string) => (
  <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, lineHeight: 1.6, margin: '6px 0' }}>{t}</div>
)

export const tr = (t: Any) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
    {Object.entries(t || {}).map(([k, v]) => (
      <Badge key={k} color={TR_COLOR[k] || C.muted}>{`${TR_LABEL[k] || k} ${qty(v)}`}</Badge>
    ))}
  </div>
)

export const rulesTable = (rows: Any[]) => (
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
        {(rows || []).map((r: Any, i: number) => (
          <tr key={i}>
            <Td style={monoTd}>{r.rule_set === '*' ? 'ALL' : r.rule_set}</Td>
            <Td style={monoTd}>
              {r.rule_code === 'MADE_IN_REGIME' ? 'MADE IN REGIME' : r.rule_code}
              {r.provisional ? (
                <>
                  {' '}
                  <Badge color="#A855F7">PROVISIONAL</Badge>
                </>
              ) : null}
            </Td>
            <Td style={monoTd}>{r.group_code || ''}</Td>
            <Td style={numTd}>
              {r.threshold === null || r.threshold === undefined ? (
                ''
              ) : (
                <>
                  <span>{r.measure === 'MIN_PCT' ? 'AT LEAST' : 'AT MOST'}</span> {qty(r.threshold)}%
                </>
              )}
            </Td>
            <Td style={numTd}>{r.actual_pct === null || r.actual_pct === undefined ? '' : `${qty(r.actual_pct)}%`}</Td>
            <Td>
              <Badge color={r.passed ? '#22C55E' : '#EF4444'}>{r.passed ? 'PASSED' : 'FAILED'}</Badge>
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)

export const contentTable = (rows: Any[]) => (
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
        {(rows || []).map((c: Any, i: number) => (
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

export const linesTable = (lines: Any[], withTreatment: boolean) => (
  <div style={{ overflowX: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          {[
            '#',
            'LEVEL',
            'ITEM',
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
        {lines.map((l: Any) => (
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
                .map((x: Any) => `${SUBJECT_LABEL[x.loss_class] || x.loss_class} ${qty(x.loss_pct)}% = ${qty(x.qty)}`)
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

export const allocTable = (rows: Any[]) =>
  rows.length === 0 ? (
    note('No lot under customs custody was used.')
  ) : (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {['LINE', 'ITEM', 'LOT', 'QTY', 'REGIME', 'ORIGIN', 'DEADLINE'].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((a: Any, i: number) => (
            <tr key={i}>
              <Td style={monoTd}>{a.line_no}</Td>
              <Td style={monoTd}>{a.item_code}</Td>
              <Td style={monoTd}>{a.lot_no}</Td>
              <Td style={numTd}>{qty(a.qty)}</Td>
              <Td>{regimeLabel(a.customs_regime)}</Td>
              <Td style={monoTd}>{a.origin_country || ''}</Td>
              <Td>{dt(a.deadline)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
