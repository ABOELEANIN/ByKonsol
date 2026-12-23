'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { Btn, C, Empty, Input, Td, Th, exo, mono } from '@/shared/ui/kit'
import { type Row, dt, nameOf, qty, regimeLabel, today } from '../../../lib/custody'
import { monoTd, numTd } from '../custody-tables'
import { Releases, Sites } from './SitesAndReleases'

/** CUSTODY: the imported lots, the customs sites and what was released without an export. */
export function LotsTab({ m }: { m: CustodyM }) {
  const { q, setQ, openOnly, setOpenOnly, custody, canEdit } = m
  return (
    <div style={{ padding: 12 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
        <div style={{ width: 280 }}>
          <Input value={q} placeholder="Search goods, lot or declaration" onChange={e => setQ(e.target.value)} />
        </div>
        <label
          style={{
            fontFamily: exo,
            fontSize: 12,
            color: C.muted,
            display: 'flex',
            gap: 6,
            alignItems: 'center',
            cursor: 'pointer',
          }}
        >
          <input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} /> ONLY LOTS WITH A
          BALANCE
        </label>
      </div>
      {custody.length === 0 ? (
        <Empty>NO IMPORTED LOTS UNDER CUSTODY</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {[
                  'GOODS/SERVICE',
                  'LOT',
                  'SITE',
                  'REGIME',
                  'ORIGIN',
                  'DECLARATION',
                  'RECEIVED',
                  'USED IN EXPORTS',
                  'RELEASED',
                  'BALANCE',
                  'UNIT',
                  'DEADLINE',
                  '',
                ].map(h => (
                  <Th key={h}>{h}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {custody.map((b: Row) => (
                <tr key={b.item_code + '|' + b.lot_no}>
                  <Td>
                    <div style={monoTd}>{b.item_code}</div>
                    <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{nameOf(b)}</div>
                  </Td>
                  <Td style={monoTd}>{b.lot_no}</Td>
                  <Td style={monoTd}>{b.site_code}</Td>
                  <Td>{regimeLabel(b.customs_regime)}</Td>
                  <Td style={monoTd}>{b.origin_country || ''}</Td>
                  <Td style={monoTd}>{b.declaration_ref || ''}</Td>
                  <Td style={numTd}>{qty(b.received_qty)}</Td>
                  <Td style={numTd}>{qty(Number(b.export_written_off_qty || 0) + Number(b.consumed_qty || 0))}</Td>
                  <Td style={numTd}>{qty(b.released_qty)}</Td>
                  <Td style={{ ...numTd, fontWeight: 600 }}>{qty(b.balance_qty)}</Td>
                  <Td style={monoTd}>{b.uom}</Td>
                  <Td>
                    {b.deadline ? (
                      <span
                        style={{
                          color: (b.days_left ?? 0) < 0 ? '#EF4444' : (b.days_left ?? 0) <= 30 ? '#F97316' : C.text,
                          fontFamily: mono,
                          fontSize: 12,
                        }}
                      >
                        {dt(b.deadline)}
                      </span>
                    ) : (
                      ''
                    )}
                  </Td>
                  <Td>
                    {canEdit && Number(b.balance_qty) > 0 && (
                      <Btn
                        variant="ghost"
                        onClick={() =>
                          m.release.open({
                            item_code: b.item_code,
                            lot_no: b.lot_no,
                            max: b.balance_qty,
                            uom: b.uom,
                            reason: 'LOCAL_USE_DUTY_PAID',
                            released_on: today(),
                          })
                        }
                      >
                        RELEASE
                      </Btn>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Sites m={m} />
      <Releases m={m} />
    </div>
  )
}
