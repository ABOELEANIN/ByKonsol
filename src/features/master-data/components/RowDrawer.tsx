'use client'

import type { Db } from '@/infra/supabase/types'
import type { Json } from '@/infra/supabase/database.types'
import { useState, useEffect } from 'react'
import { momentText } from '@/shared/lib/when'
import { myPartnerCompaniesJ, mdxPage } from '../data/masterData'
import { departmentNames } from '../data/tables'
import { Drawer, Btn, C, Field, Select, Input, mono, exo } from '@/shared/ui/kit'
import { rowsOf, unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import PortPicker from '@/shared/ui/PortPicker'
import { blank, Chip, Picture } from './masterTablesShared'
import type { EditRow, Tbl } from './masterTablesShared'
import { ColumnLookup } from './ColumnLookup'

type Named = { id: string; name: string }
/** Who a row of this organization can be assigned to: its departments, and the external organizations linked to it. */
function useAssignees(supabase: Db, owner: string) {
  const [extCos, setExtCos] = useState<Named[]>([])
  const [depts, setDepts] = useState<Named[]>([])
  const [why, setWhy] = useState('')
  const [round, setRound] = useState(0)
  useEffect(() => {
    if (!owner) return
    let live = true // the answer for the organization chosen before does not count
    setExtCos([])
    setDepts([])
    setWhy('')
    // external companies linked to the row's company by Tax ID, and its departments (internal stakeholders)
    Promise.all([
      myPartnerCompaniesJ(supabase, { p_company: owner, p_with_users: true }),
      departmentNames(supabase, owner),
    ]).then(([partners, own]) => {
      if (!live) return
      setWhy(unread(partners, own))
      setExtCos(
        rowsOf<{ organization_id: string; name: string }>(partners.data).map(r => ({
          id: r.organization_id,
          name: r.name,
        })),
      )
      setDepts(rowsOf<Named>(own.data))
    })
    return () => {
      live = false
    }
  }, [owner, supabase, round])
  return { extCos, depts, why, again: () => setRound(n => n + 1) }
}

/** The people a row is shown to: chosen departments inside, chosen organizations outside. */
function AssignedTo({
  supabase,
  owner,
  editRow,
  setEditRow,
  canWrite,
}: {
  supabase: Db
  owner: string
  editRow: EditRow
  setEditRow: (v: EditRow) => void
  canWrite: boolean
}) {
  const { extCos, depts, why, again } = useAssignees(supabase, owner)
  const toggle = (k: 'at' | 'ad', id: string) => {
    const cur = new Set(editRow[k] || [])
    if (cur.has(id)) cur.delete(id)
    else cur.add(id)
    setEditRow({ ...editRow, [k]: Array.from(cur) })
  }
  return (
    <div
      style={{
        borderTop: `1px solid ${C.border}`,
        paddingTop: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ fontFamily: mono, fontSize: 12, color: '#FBBF24', letterSpacing: '0.03em' }}>
        ASSIGNED TO · EXTERNAL ORGANIZATIONS SEE ONLY RECORDS ASSIGNED TO THEM
      </div>
      {!owner ? (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>Choose the organization first.</div>
      ) : why ? (
        <NoAnswer why={why} again={again} />
      ) : (
        <>
          <Field label="INTERNAL · DEPARTMENTS">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {depts.length === 0 && (
                <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No departments yet</span>
              )}
              {depts.map(d => (
                <Chip key={d.id} on={(editRow.ad || []).includes(d.id)} onClick={() => canWrite && toggle('ad', d.id)}>
                  {d.name}
                </Chip>
              ))}
            </div>
          </Field>
          <Field label="EXTERNAL · LINKED ORGANIZATIONS">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {extCos.length === 0 && (
                <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
                  No linked external organizations yet
                </span>
              )}
              {extCos.map(c => (
                <Chip key={c.id} on={(editRow.at || []).includes(c.id)} onClick={() => canWrite && toggle('at', c.id)}>
                  {c.name}
                </Chip>
              ))}
            </div>
          </Field>
        </>
      )}
    </div>
  )
}

type Col = Tbl['cols'][number]
/** The keys of the tables this one refers to, offered as suggestions */
function useRefKeys(supabase: Db, t: Tbl, tables: Tbl[]) {
  const [refKeys, setRefKeys] = useState<Record<string, string[]>>({})
  useEffect(() => {
    const refs = Array.from(new Set(t.cols.map(c => c.ref).filter(Boolean))) as string[]
    refs.forEach(async code => {
      if (code === 'UNL') return // 40,000 places: the place picker searches while you type
      const rt = tables.find(x => x.code === code)
      if (!rt) return
      const { data } = await mdxPage(supabase, { p_table: rt.id, p_q: '', p_offset: 0, p_limit: 500 })
      setRefKeys(k => ({ ...k, [code]: ((data || []) as { row_key: string }[]).map(r => r.row_key) }))
    })
  }, [t, tables, supabase])
  return refKeys
}

type CellProps = {
  c: Col
  v: NonNullable<Json>
  set: (v: Json | undefined) => void
  canWrite: boolean
  name: string
  keys: string[]
}
/** The choices of a column that has a fixed list, or nothing */
function choicesOf(c: Col) {
  if (c.t === 'yesno')
    return [
      { value: 'Y', label: 'Yes (Y)' },
      { value: 'N', label: 'No (N)' },
    ]
  return c.t === 'list' && c.list?.length ? c.list.map(o => ({ value: o, label: o })) : null
}
const Typed = ({ c, v, set, canWrite, name, keys }: CellProps) => (
  <>
    {c.t === 'image' && !blank(v) && (
      <div style={{ marginBottom: 6 }}>
        <Picture src={v} alt={name} />
      </div>
    )}
    <Input
      value={String(v)}
      disabled={!canWrite}
      type={c.t === 'date' ? 'date' : 'text'}
      inputMode={c.t === 'number' ? 'decimal' : undefined}
      list={c.ref ? `ref-${c.n}` : undefined}
      onChange={e => set(e.target.value)}
    />
    {c.ref && (
      <datalist id={`ref-${c.n}`}>
        {keys.map(k => (
          <option key={k} value={k} />
        ))}
      </datalist>
    )}
  </>
)
function Cell(p: CellProps) {
  const { c, v, set, canWrite } = p
  if (c.look)
    return <ColumnLookup column={c.look} label={c.label || c.n} value={v} disabled={!canWrite} onChange={set} />
  const options = choicesOf(c)
  if (options) return <Select value={String(v)} disabled={!canWrite} onChange={set} placeholder="—" options={options} />
  if (c.ref === 'UNL' && canWrite) return <PortPicker value={String(v)} onChange={set} />
  return <Typed {...p} />
}
function labelOf(c: Col) {
  if (c.cx) return `${(c.label || c.n).toUpperCase()} · YOUR COLUMN`
  return c.ref ? `${c.n} → ${c.ref}` : c.n
}

type Props = {
  t: Tbl
  tables: Tbl[]
  supabase: Db
  editRow: EditRow
  setEditRow: (v: EditRow | null) => void
  canWrite: boolean
  companies: { id: string; name: string }[]
  showCompany: boolean
  assignable: boolean
  myTenant: string
  isAdmin: boolean
  busy: boolean
  onSave: () => void
  onDelete: () => void
}
const Buttons = ({ editRow, setEditRow, canWrite, busy, onSave, onDelete }: Props) => (
  <>
    {editRow.row && canWrite && (
      <Btn variant="ghost" color={C.red} disabled={busy} onClick={onDelete}>
        DELETE
      </Btn>
    )}
    <Btn variant="ghost" color={C.sec} onClick={() => setEditRow(null)}>
      {canWrite ? 'CANCEL' : 'CLOSE'}
    </Btn>
    {canWrite && (
      <Btn disabled={busy} onClick={onSave}>
        SAVE
      </Btn>
    )}
  </>
)
const Owner = ({ editRow, setEditRow, companies }: Props) => (
  <Field label="ORGANIZATION" required>
    <Select
      value={editRow.tenant}
      onChange={v => setEditRow({ ...editRow, tenant: v, at: [], ad: [] })} // the ticks belong to the organization before
      options={companies.map(c => ({ value: c.id, label: c.name }))}
    />
  </Field>
)

// ─── Row drawer ─────────────────────────────────────────────────────────────
export function RowDrawer(p: Props) {
  const { t, tables, supabase, editRow, setEditRow, canWrite, showCompany, assignable, myTenant, isAdmin } = p
  const refKeys = useRefKeys(supabase, t, tables)
  const owner = editRow.tenant || (isAdmin ? '' : myTenant)
  const name = editRow.row?.row_key
  const set = (n: string, v: Json | undefined) => setEditRow({ ...editRow, data: { ...editRow.data, [n]: v } })
  return (
    <Drawer
      open
      onClose={() => setEditRow(null)}
      width={520}
      kicker={`${t.code} · ${t.title.toUpperCase()}`}
      title={editRow.row ? editRow.row.row_key : 'New row'}
      footer={<Buttons {...p} />}
    >
      {showCompany && <Owner {...p} />}
      {t.cols.map(c => (
        <Field key={c.n} label={labelOf(c)} required={c.req || t.key_cols.includes(c.n)}>
          <Cell
            c={c}
            v={editRow.data[c.n] ?? ''}
            set={v => set(c.n, v)}
            canWrite={canWrite}
            name={name || c.n}
            keys={refKeys[c.ref || ''] || []}
          />
        </Field>
      ))}
      {assignable && (
        <AssignedTo supabase={supabase} owner={owner} editRow={editRow} setEditRow={setEditRow} canWrite={canWrite} />
      )}
      {editRow.row && (
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
          LAST CHANGED {momentText(editRow.row.updated_at)}
        </div>
      )}
    </Drawer>
  )
}
