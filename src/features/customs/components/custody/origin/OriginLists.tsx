'use client'
import { Badge, C, Empty, Td, Th, exo, mono } from '@/shared/ui/kit'
import { type Row, dt, qty } from '../../../lib/custody'
import { Heading, monoTd, numTd } from '../custody-tables'

const CHECK_COLS = ['#', 'EXPORT', 'GOODS/SERVICE', 'AGREEMENT', 'DATE', 'EX-WORKS VALUE', 'REFERENCE', 'RESULT']

export function SavedResults({ om }: { om: Row }) {
  return (
    <>
      <Heading top={24}>SAVED RESULTS</Heading>
      {(om.results || []).length === 0 ? (
        <Empty>NO RESULTS SAVED YET</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {CHECK_COLS.map(h => (
                  <Th key={h}>{h}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(om.results || []).map((d: Row) => (
                <tr key={d.id}>
                  <Td style={monoTd}>{d.id}</Td>
                  <Td style={monoTd}>{d.consumption_id ? `#${d.consumption_id}` : d.lot_no || ''}</Td>
                  <Td style={monoTd}>{d.item_code}</Td>
                  <Td style={monoTd}>{d.scheme_code}</Td>
                  <Td>{dt(d.as_of)}</Td>
                  <Td style={numTd}>{qty(d.ex_works)}</Td>
                  <Td style={monoTd}>{d.reference || ''}</Td>
                  <Td>
                    <Badge color={d.qualifies ? '#22C55E' : '#EF4444'}>
                      {d.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}
                    </Badge>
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

export function Agreements({ om }: { om: Row }) {
  return (
    <>
      <Heading top={24}>AGREEMENTS AND RULES</Heading>
      {(om.schemes || []).map((s: Row) => (
        <div key={s.scheme_code} style={{ marginBottom: 10 }}>
          <div style={{ fontFamily: mono, fontSize: 12, color: C.text }}>
            {s.scheme_code} · {s.name_en || ''}
          </div>
          {(s.rules || []).map((r: Row, i: number) => (
            <div
              key={i}
              style={{
                fontFamily: exo,
                fontSize: 12,
                color: C.muted,
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                alignItems: 'center',
                marginInlineStart: 12,
              }}
            >
              <span style={monoTd}>
                {r.rule_set} · {r.rule_code}
                {r.hs_prefix ? ` · HS ${r.hs_prefix}` : ''} · {r.group_code}{' '}
                <span>{r.measure === 'MIN_PCT' ? 'AT LEAST' : 'AT MOST'}</span> {qty(r.pct)}%
              </span>
              {r.provisional && <Badge color="#A855F7">PROVISIONAL</Badge>}
              {r.source && <span style={{ color: C.faint }}>{r.source}</span>}
            </div>
          ))}
        </div>
      ))}
    </>
  )
}
