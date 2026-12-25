'use client'
import { C, Td, Th, exo, mono } from '@/shared/ui/kit'
import type { MasterTablesM } from '../../hooks/useMasterTables'
import { Picture, blank, type Row, type Tbl } from '../masterTablesShared'
import { pressRow } from '@/shared/ui/press'
import { Sign } from '@/shared/ui/Sign'

/** The rows of the chosen list; a click opens one. */
export function RowsTable({ m, sel, rows }: { m: MasterTablesM; sel: Tbl; rows: Row[] }) {
  const showCompanyCol = m.perOrganization
  return (
    <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
      <thead style={{ position: 'sticky', top: 0, background: C.surface, zIndex: 1 }}>
        <tr>
          {showCompanyCol && <Th>ORGANIZATION</Th>}
          {sel.cols.map(c => (
            <Th key={c.n}>
              {c.cx ? (
                <span title={`${c.n} · your organization's column`} style={{ color: '#6366F1' }}>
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
            </Th>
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
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(56,189,248,0.05)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >
            {showCompanyCol && <Td style={{ whiteSpace: 'nowrap' }}>{m.companyName(r.tenant_id)}</Td>}
            {sel.cols.map(c => {
              const v = r.data[c.n]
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
                    textAlign: c.t === 'number' ? 'right' : 'left',
                  }}
                >
                  {c.t === 'image' ? <Picture src={v} alt={r.row_key} /> : blank(v) ? '' : String(v)}
                </Td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
