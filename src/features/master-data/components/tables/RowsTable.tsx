'use client'
import { C, Td, exo, mono } from '@/shared/ui/kit'
import type { MasterTablesM } from '../../hooks/useMasterTables'
import { Picture, blank, type Row, type Tbl } from '../masterTablesShared'
import { pressRow } from '@/shared/ui/press'
import { LoadSign } from '@/shared/ui/LoadSign'
import { Sign } from '@/shared/ui/Sign'
import { SortTh } from '@/shared/ui/table/SortTh'

/** One value of a row. In the list of transport modes (MOT) a load type has its picture before the code. */
function Value({ sel, c, r }: { sel: Tbl; c: Tbl['cols'][number]; r: Row }) {
  const v = r.data[c.n]
  if (c.t === 'image') return <Picture src={v} alt={r.row_key} />
  if (blank(v)) return null
  if (sel.code !== 'MOT' || c.n !== 'MOT_CODE') return String(v)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <LoadSign load={String(v)} size={28} />
      {String(v)}
    </span>
  )
}

/** The rows of the chosen list; a click opens one. */
export function RowsTable({ m, sel, rows }: { m: MasterTablesM; sel: Tbl; rows: Row[] }) {
  const showCompanyCol = m.perOrganization
  return (
    <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
      <thead style={{ position: 'sticky', top: 0, background: C.surface, zIndex: 1 }}>
        <tr>
          {showCompanyCol && <SortTh {...m.sorting} col="ORGANIZATION" />}
          {sel.cols.map(c => (
            <SortTh key={c.n} {...m.sorting} col={c.n}>
              {c.cx ? (
                <span title={`${c.n} · your organization's column`} style={{ color: '#4754E8' }}>
                  {(c.label || c.n).toUpperCase()}
                </span>
              ) : (
                c.n
              )}
              {sel.key_cols.includes(c.n) && (
                <span title="Key column" style={{ marginInlineStart: 4 }}>
                  <Sign name="key" />
                </span>
              )}
            </SortTh>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr
            key={r.tenant_id + r.row_key}
            {...pressRow(() =>
              m.form.open({
                row: r,
                data: { ...r.data },
                tenant: r.tenant_id,
                at: r.assigned_tenants,
                ad: r.assigned_departments,
              }),
            )}
            style={{ cursor: 'pointer' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(18,154,241,0.05)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >
            {showCompanyCol && <Td style={{ whiteSpace: 'nowrap' }}>{m.companyName(r.tenant_id)}</Td>}
            {sel.cols.map(c => {
              return (
                <Td
                  key={c.n}
                  style={{
                    whiteSpace: 'nowrap',
                    maxWidth: 360,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    fontFamily: sel.key_cols.includes(c.n) || c.ref ? mono : exo,
                    color: sel.key_cols.includes(c.n) ? C.text : C.sec,
                    textAlign: c.t === 'number' ? 'end' : 'start',
                  }}
                >
                  <Value sel={sel} c={c} r={r} />
                </Td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
