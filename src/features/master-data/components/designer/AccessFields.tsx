'use client'
import { C, Field, Select, exo, mono } from '@/shared/ui/kit'
import type { TableDesign } from '../../hooks/useTableDesign'
import { NO_ACCESS_YET } from '../../lib/tableDesign'
import { LEVELS, LV_COLOR, PLATFORM, ROLE_COLS, isCompanyAccess, type Level } from '../masterTablesShared'

/** Who may read and write the table, and, for a table per organization, which one it belongs to. */
export function AccessFields({ m, companies }: { m: TableDesign; companies: { id: string; name: string }[] }) {
  const { t } = m
  return (
    <>
      <Field label="ACCESS · SECTION 6 OWNERSHIP MATRIX">
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 200px',
              gap: 8,
              alignItems: 'center',
              padding: '8px 12px',
              background: C.bg,
              borderBottom: `1px solid ${C.border}`,
            }}
          >
            <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>Super Admin · Portal Admin</span>
            <span style={{ fontFamily: mono, fontSize: 12, color: LV_COLOR.F }}>FULL (always)</span>
          </div>
          {ROLE_COLS.map(r => (
            <div
              key={r.k}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 200px',
                gap: 8,
                alignItems: 'center',
                padding: '6px 12px',
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              <span style={{ fontFamily: exo, fontSize: 13, color: C.text }}>{r.label}</span>
              <Select
                value={t.access?.[r.k] || 'R'}
                onChange={v => m.up({ access: { ...(t.access || NO_ACCESS_YET), [r.k]: v as Level } })}
                options={LEVELS.map(l => ({ value: l.v, label: l.label }))}
                style={{ padding: '6px 8px', fontSize: 13, color: LV_COLOR[t.access?.[r.k] || 'R'] }}
              />
            </div>
          ))}
          <div style={{ padding: '8px 12px', fontFamily: exo, fontSize: 13, color: C.sec, background: C.bg }}>
            {isCompanyAccess(t.access)
              ? 'Per organization: each organization keeps its own rows (Own organization, Read own and Assigned work on those rows).'
              : 'Portal reference: one shared list for every organization; only portal admins edit it.'}
          </div>
        </div>
      </Field>
      {isCompanyAccess(t.access) && (
        <Field label="ORGANIZATION">
          <Select
            value={t.tenant_id || ''}
            onChange={v => m.up({ tenant_id: v || null })}
            placeholder="Every organization (each keeps its own rows)"
            options={companies.filter(c => c.id !== PLATFORM).map(c => ({ value: c.id, label: c.name }))}
          />
        </Field>
      )}
    </>
  )
}
