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

function Verdict({ yes }: { yes?: boolean | null }) {
  if (yes === null || yes === undefined) return <Badge color={C.muted}>CANNOT CHECK</Badge>
  return <Badge color={yes ? '#22C55E' : '#EF4444'}>{yes ? 'QUALIFIES' : 'DOES NOT QUALIFY'}</Badge>
}
function AgreementRow({ x, open, onPick }: { x: Row; open: boolean; onPick: (code: string) => void }) {
  return (
    <tr
      {...pressRow(() => onPick(x.scheme_code ?? ''))}
      style={{
        cursor: 'pointer',
        background: open ? 'rgba(249,115,22,0.08)' : undefined,
      }}
    >
      <Td style={monoTd}>{x.scheme_code}</Td>
      <Td>
        <Verdict yes={x.qualifies} />
      </Td>
      <Td style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{x.error || ''}</Td>
    </tr>
  )
}
function NotInCustody({ list }: { list: Row[] }) {
  if (!list.length) return null
  return (
    <>
      <Heading>NOT IN CUSTODY (COUNTS AS NON-ORIGINATING)</Heading>
      {note(list.map(n => `${n.item_code}: ${qty(n.qty_not_in_custody)}`).join(' · '))}
    </>
  )
}

function WhatWasChecked({ res }: { res: Row }) {
  return (
    <>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 6 }}>
        {res.item_code}
        {res.hs_code ? ` · HS ${res.hs_code}` : ''} · {qty(res.qty)} {res.uom || ''} · {dt(res.as_of)}
      </div>
      {!res.hs_code &&
        note(
          'These goods have no HS code: agreements with rules by HS chapter (PEM) cannot be checked until they have one.',
        )}
    </>
  )
}

/** Which agreements the goods qualify for, and why: the rules of the one that is clicked. */
export function ItemResult({ res }: { res: Row }) {
  const all = res.schemes || []
  const [picked, setPicked] = useState('')
  // checked again for another agreement: the one that was clicked before may not be in the answer
  const shown = all.find(x => x.scheme_code === picked) || all.find(x => x.qualifies !== null) || all[0]
  const sel = shown?.scheme_code
  return (
    <div style={{ marginTop: 16 }}>
      <WhatWasChecked res={res} />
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
            {all.map((x: Row) => (
              <AgreementRow key={x.scheme_code} x={x} open={sel === x.scheme_code} onPick={setPicked} />
            ))}
          </tbody>
        </table>
      </div>
      {shown && !shown.error && <Agreement x={shown} />}
      <Heading>ICDS THAT WOULD BE DEDUCTED</Heading>
      {allocTable(res.allocations || [])}
      <NotInCustody list={res.not_in_custody || []} />
    </div>
  )
}
