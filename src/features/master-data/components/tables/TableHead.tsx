'use client'
import { Badge, Btn, C, Input, exo, mono, orb } from '@/shared/ui/kit'
import type { MasterTablesM } from '../../hooks/useMasterTables'
import CompanyColumnsButton from '../CompanyColumns'
import { LV_COLOR, LV_SHORT, ROLE_COLS, gc, type Me, type Tbl } from '../masterTablesShared'

/** What the chosen list is, who may do what with it, and its search. */
export function TableHead({ m, sel, me }: { m: MasterTablesM; sel: Tbl; me: Me }) {
  return (
    <div
      style={{
        padding: '16px 24px',
        borderBottom: `1px solid ${C.border}`,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 16,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ flex: 1, minWidth: 240 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Badge color={gc(sel.grp)}>{sel.code}</Badge>
          <span style={{ fontFamily: orb, fontWeight: 700, fontSize: 15, color: C.text, letterSpacing: '0.01em' }}>
            {sel.title}
          </span>
          <Badge color={sel.scope === 'portal' ? '#38BDF8' : '#22C55E'}>
            {sel.scope === 'portal'
              ? 'PORTAL REFERENCE'
              : sel.tenant_id
                ? `ORGANIZATION · ${m.companyName(sel.tenant_id).toUpperCase()}`
                : 'PER ORGANIZATION'}
          </Badge>
          <Badge>{sel.kind.toUpperCase()}</Badge>
          {m.levels[sel.id] && <Badge color={LV_COLOR[m.levels[sel.id]]}>YOU: {LV_SHORT[m.levels[sel.id]]}</Badge>}
        </div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 6, letterSpacing: '0.03em' }}>
          KEY {sel.key_cols.join(' + ') || sel.cols[0]?.n} · {m.total.toLocaleString()} ROW
          {m.total === 1 ? '' : 'S'}
          {m.q ? ' MATCHING' : ''} · {sel.cols.length} COLUMNS
        </div>
        {me.isPlatformAdmin && sel.access && (
          <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            {ROLE_COLS.map(r => (
              <Badge key={r.k} color={LV_COLOR[sel.access[r.k]] || C.sec}>
                {r.label.toUpperCase()}: {LV_SHORT[sel.access[r.k]] || '—'}
              </Badge>
            ))}
          </div>
        )}
        {sel.descr && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, maxWidth: 900 }}>{sel.descr}</div>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Input value={m.q} onChange={e => m.setQ(e.target.value)} placeholder="Search rows…" style={{ width: 220 }} />
        {m.canWrite && (
          <Btn onClick={() => m.form.open({ row: null, data: {}, tenant: m.writeTenant, at: [], ad: [] })}>+ ROW</Btn>
        )}
        <CompanyColumnsButton code={sel.code} onChanged={() => void m.loadTables()} />
        {me.isSuperAdmin && (
          <Btn
            variant="ghost"
            onClick={() => m.design.open({ ...structuredClone(sel), cols: sel.cols.filter(c => !c.cx) })}
          >
            ✎ TABLE
          </Btn>
        )}
      </div>
    </div>
  )
}
