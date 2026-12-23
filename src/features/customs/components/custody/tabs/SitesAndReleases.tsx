'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { Btn, C, Empty, Td, Th } from '@/shared/ui/kit'
import { type Row, REASONS, dt, qty, regimeLabel } from '../../../lib/custody'
import { Heading, monoTd, numTd } from '../custody-tables'
import { pressRow } from '@/shared/ui/press'

export function Sites({ m }: { m: CustodyM }) {
  const { sites, canEdit } = m
  return (
    <>
      <Heading top={20}>CUSTOMS SITES</Heading>
      {sites.length === 0 ? (
        <Empty>NO SITES YET</Empty>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['SITE', 'NAME', 'REGIME', 'FROM', 'TO', 'LOTS'].map(h => (
                <Th key={h}>{h}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sites.map((s: Row) => (
              <tr
                key={s.site_code}
                {...pressRow(canEdit && (() => m.site.open({ ...s })))}
                style={{ cursor: canEdit ? 'pointer' : 'default' }}
              >
                <Td style={monoTd}>{s.site_code}</Td>
                <Td>{s.name_en || s.name_ar}</Td>
                <Td>{regimeLabel(s.customs_regime)}</Td>
                <Td>{dt(s.effective_from)}</Td>
                <Td>{dt(s.effective_to)}</Td>
                <Td style={numTd}>{s.lots}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

export function Releases({ m }: { m: CustodyM }) {
  const { homeV, canEdit, call } = m
  if (!(homeV.releases || []).length) return null
  return (
    <>
      <Heading top={20}>RELEASES WITHOUT EXPORT</Heading>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {['#', 'GOODS/SERVICE', 'LOT', 'REASON', 'QTY', 'DATE', 'DECLARATION', ''].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(homeV.releases || []).map((r: Row) => (
            <tr key={r.release_id}>
              <Td style={monoTd}>
                {r.release_id}
                {r.kind === 'REVERSAL' ? ` ↩ ${r.reverses_id}` : ''}
              </Td>
              <Td style={monoTd}>{r.item_code}</Td>
              <Td style={monoTd}>{r.lot_no}</Td>
              <Td>{r.kind === 'REVERSAL' ? 'REVERSAL' : REASONS.find(x => x.value === r.reason)?.label || r.reason}</Td>
              <Td style={numTd}>
                {r.kind === 'REVERSAL' ? '-' : ''}
                {qty(r.qty)}
              </Td>
              <Td>{dt(r.released_on)}</Td>
              <Td style={monoTd}>{r.declaration_ref || ''}</Td>
              <Td>
                {canEdit && r.kind === 'RELEASE' && !r.reversed && (
                  <Btn
                    variant="ghost"
                    color={C.muted}
                    onClick={() => {
                      if (window.confirm('Reverse this release? The quantity comes back into custody.'))
                        call('fn_cmp_release_reverse', { p_release_id: r.release_id }, 'REVERSED')
                    }}
                  >
                    REVERSE
                  </Btn>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
