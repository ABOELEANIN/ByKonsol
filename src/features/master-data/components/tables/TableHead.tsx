'use client'
import { plural } from '@/shared/lib/format'
import { Badge, Btn, C, Input, exo, mono, orb } from '@/shared/ui/kit'
import type { MasterTablesM } from '../../hooks/useMasterTables'
import CompanyColumnsButton from '../CompanyColumns'
import { LV_COLOR, LV_SHORT, ROLE_COLS, gc, type Me, type Tbl } from '../masterTablesShared'
import { EntryNote } from '@/shared/ui/EntryNote'
import { Sign } from '@/shared/ui/Sign'

function whose(sel: Tbl, companyName: (id: string) => string) {
  if (sel.scope === 'portal') return 'PORTAL REFERENCE'
  return sel.tenant_id ? `ORGANIZATION · ${companyName(sel.tenant_id).toUpperCase()}` : 'PER ORGANIZATION'
}
function Title({ m, sel }: { m: MasterTablesM; sel: Tbl }) {
  const level = m.levels[sel.id]
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <Badge color={gc(sel.grp)}>{sel.code}</Badge>
      <span style={{ fontFamily: orb, fontWeight: 700, fontSize: 15, color: C.text, letterSpacing: '0.01em' }}>
        {sel.title}
      </span>
      <Badge color={sel.scope === 'portal' ? '#129AF1' : '#22C55E'}>{whose(sel, m.companyName)}</Badge>
      <Badge>{sel.kind.toUpperCase()}</Badge>
      {level && <Badge color={LV_COLOR[level]}>YOU: {LV_SHORT[level]}</Badge>}
    </div>
  )
}
/** Admins see what every role may do. */
const Access = ({ access }: { access: Tbl['access'] }) => (
  <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
    {ROLE_COLS.map(r => (
      <Badge key={r.k} color={LV_COLOR[access[r.k]] || C.sec}>
        {r.label.toUpperCase()}: {LV_SHORT[access[r.k]] || '—'}
      </Badge>
    ))}
  </div>
)

/** The search, and what this person may do with the list */
function Buttons({ m, sel, me }: { m: MasterTablesM; sel: Tbl; me: Me }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <Input value={m.q} onChange={e => m.setQ(e.target.value)} placeholder="Search rows…" style={{ width: 220 }} />
      {m.canUpload && (
        <Btn variant="ghost" color={C.blue} onClick={() => m.setUploading(true)}>
          UPLOAD
        </Btn>
      )}
      {m.canWrite && (
        <Btn onClick={() => m.form.open({ row: null, data: {}, tenant: m.writeTenant, at: [], ad: [] })}>+ ROW</Btn>
      )}
      <CompanyColumnsButton code={sel.code} onChanged={() => void m.loadTables()} />
      {me.isSuperAdmin && (
        <Btn
          variant="ghost"
          onClick={() => m.design.open({ ...structuredClone(sel), cols: sel.cols.filter(c => !c.cx) })}
        >
          <Sign name="edit" /> TABLE
        </Btn>
      )}
    </div>
  )
}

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
        <Title m={m} sel={sel} />
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 6, letterSpacing: '0.03em' }}>
          KEY {sel.key_cols.join(' + ') || sel.cols[0]?.n} · {plural(m.total, 'ROW')}
          {m.q ? ' MATCHING' : ''} · {sel.cols.length} COLUMNS
        </div>
        {me.isPlatformAdmin && sel.access && <Access access={sel.access} />}
        <div style={{ marginTop: 6 }}>
          <EntryNote
            mode={m.entryMode}
            manual="Locations & sites are entered by hand only. Uploading is switched off in Settings."
            source="Locations & sites are read from a source only. Adding and editing by hand is switched off in Settings."
          />
        </div>
        {sel.standard && sel.standard_checked && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6 }}>
            {`The codes follow ${[sel.standard, sel.edition].filter(Boolean).join(' · ')}, compared on ${sel.standard_checked}`}
          </div>
        )}
        {sel.descr && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, maxWidth: 900 }}>{sel.descr}</div>
        )}
      </div>
      <Buttons m={m} sel={sel} me={me} />
    </div>
  )
}
