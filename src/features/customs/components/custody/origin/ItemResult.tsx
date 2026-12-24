'use client'
import { useState } from 'react'
import { Badge, C, Td, Th, exo, mono } from '@/shared/ui/kit'
import { type Row, dt, qty } from '../../../lib/custody'
import { Heading, allocTable, contentTable, monoTd, note, rulesTable } from '../custody-tables'
import { pressRow } from '@/shared/ui/press'

const Agreement = ({ x }: { x: Row }) => (
  <>
    <Heading>
      {x.scheme_code} · <span>RULES</span>
    </Heading>
    {rulesTable(x.rules || [])}
    <Heading>ORIGIN SHARE</Heading>
    {contentTable(x.content || [])}
  </>
)

/** Which agreements the goods qualify for, and why: the rules of the one that is clicked. */
export function ItemResult({ res }: { res: Row }) {
  const all = res.schemes || []
  const [picked, setPicked] = useState('')
  // checked again for another agreement: the one that was clicked before may not be in the answer
  const shown = all.find(x => x.scheme_code === picked) || all.find(x => x.qualifies !== null) || all[0]
  const sel = shown?.scheme_code
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 6 }}>
        {res.item_code}
        {res.hs_code ? ` · HS ${res.hs_code}` : ''} · {qty(res.qty)} {res.uom || ''} · {dt(res.as_of)}
      </div>
      {!res.hs_code &&
        note(
          'These goods have no HS code: agreements with rules by HS chapter (PEM) cannot be checked until they have one.',
        )}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['AGREEMENT', 'RESULT', ''].map(h => (
                <Th key={h}>{h}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(res.schemes || []).map((x: Row) => (
              <tr
                key={x.scheme_code}
                {...pressRow(() => setPicked(x.scheme_code ?? ''))}
                style={{
                  cursor: 'pointer',
                  background: sel === x.scheme_code ? 'rgba(249,115,22,0.08)' : undefined,
                }}
              >
                <Td style={monoTd}>{x.scheme_code}</Td>
                <Td>
                  {x.qualifies === null || x.qualifies === undefined ? (
                    <Badge color={C.muted}>CANNOT CHECK</Badge>
                  ) : (
                    <Badge color={x.qualifies ? '#22C55E' : '#EF4444'}>
                      {x.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}
                    </Badge>
                  )}
                </Td>
                <Td style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{x.error || ''}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown && !shown.error && <Agreement x={shown} />}
      <Heading>ICDS THAT WOULD BE DEDUCTED</Heading>
      {allocTable(res.allocations || [])}
      {(res.not_in_custody || []).length > 0 && (
        <>
          <Heading>NOT IN CUSTODY (COUNTS AS NON-ORIGINATING)</Heading>
          {note((res.not_in_custody || []).map((n: Row) => `${n.item_code}: ${qty(n.qty_not_in_custody)}`).join(' · '))}
        </>
      )}
    </div>
  )
}
