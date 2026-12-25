'use client'
import { plural } from '@/shared/lib/format'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Badge, Btn, C, Drawer, Empty, Field, Input, Panel, exo, mono, useToast } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { Waiting } from '@/shared/ui/NoAnswer'
import { refusal } from '@/shared/ui/refusal'
import { assignmentCounts, forceDelete } from '../data/structure'
import { counted } from '../lib/people'
import { companyDepartments, departmentMembers } from '../data/reads'
import { deleteDepartment, insertDepartment, updateDepartment } from '../data/tables'

interface Dept {
  id: string
  name: string
  is_default: boolean
}

type Props = { companyId: string; companyName: string; isSuperAdmin: boolean; onChanged?: () => void }
type Flash = ReturnType<typeof useToast>['flash']

/** The departments with their members and assigned steps, and what is done with them */
function useDepartments({ companyId, onChanged }: Props, flash: Flash) {
  const supabase = createClient()
  const [depts, setDepts] = useState<Dept[]>([])
  const [members, setMembers] = useState<Record<string, number>>({})
  const [assigned, setAssigned] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const [editing, setEditing] = useState<Dept | null>(null)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [confirmDel, setConfirmDel] = useState<Dept | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const newest = latest()
    setLoading(true)
    setWhy('')
    const answer = await companyDepartments(supabase, companyId)
    const list = (answer.data || []) as Dept[]
    const ids = list.map(d => d.id)
    const [people, ...counts] = await Promise.all([
      ids.length ? departmentMembers(supabase, ids) : undefined,
      ...ids.map(id => assignmentCounts(supabase, { p_kind: 'department', p_id: id })),
    ])
    if (!newest()) return
    // a count that could not be read is not 0: a department with steps would look free to delete
    const failed = unread(answer, people, ...counts)
    if (failed) return setWhy(failed)
    const m: Record<string, number> = {}
    for (const r of (people?.data || []) as { department_id: string }[])
      m[r.department_id] = (m[r.department_id] || 0) + 1
    setDepts(list)
    setMembers(m)
    setAssigned(Object.fromEntries(ids.map((id, n) => [id, Number(counts[n].data?.[0]?.active_assignments || 0)])))
    setLoading(false)
  }, [companyId, supabase, latest])
  useEffect(() => {
    load()
  }, [load])

  async function save() {
    const n = name.trim()
    if (!n || busy) return
    setBusy(true)
    const answer = editing
      ? await updateDepartment(supabase, editing.id, { name: n, updated_at: new Date().toISOString() })
      : await insertDepartment(supabase, { organization_id: companyId, name: n, owned_by_manager_id: null })
    setBusy(false)
    const refused = refusal(answer)
    if (refused) return flash(refused, false)
    flash(editing ? 'Department renamed' : 'Department added')
    setOpen(false)
    load()
    onChanged?.()
  }

  async function remove(d: Dept, force: boolean) {
    setBusy(true)
    const answer = force
      ? await forceDelete(supabase, { p_kind: 'department', p_id: d.id })
      : await deleteDepartment(supabase, d.id)
    setBusy(false)
    const refused = refusal(answer)
    if (refused) return flash(refused, false)
    flash('Department deleted')
    setConfirmDel(null)
    load()
    onChanged?.()
  }

  const start = (d: Dept | null) => {
    setEditing(d)
    setName(d?.name || '')
    setOpen(true)
  }
  return {
    ...{ depts, members, assigned, loading, why, load, editing, open, setOpen, name, setName, start },
    ...{ confirmDel, setConfirmDel, busy, save, remove },
  }
}
type Part = { m: ReturnType<typeof useDepartments> }

function DeptRow({ m, d, isSuperAdmin }: Part & { d: Dept; isSuperAdmin: boolean }) {
  const a = m.assigned[d.id] || 0
  const inIt = m.members[d.id] || 0
  const blocked = a > 0 && !isSuperAdmin
  return (
    <div style={{ padding: '9px 16px', borderBottom: `1px solid ${C.border}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: C.text, flex: 1 }}>
          {d.name} {d.is_default && <Badge color={C.orange}>DEFAULT</Badge>}
        </span>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em' }}>
          {plural(inIt, 'MEMBER')} · {plural(a, 'ASSIGNED STEP')}
        </span>
        <Btn small variant="ghost" color={C.sec} onClick={() => m.start(d)}>
          RENAME
        </Btn>
        <Btn
          small
          variant="ghost"
          color={C.red}
          disabled={blocked}
          title={blocked ? `Blocked: ${a} step assignment(s). Only the Portal Super Admin can override.` : 'Delete'}
          onClick={() => m.setConfirmDel(d)}
        >
          DELETE
        </Btn>
      </div>
    </div>
  )
}

function NameDrawer({ m, companyName }: Part & { companyName: string }) {
  const { open, setOpen, editing, busy, name, setName, save } = m
  return (
    <Drawer
      open={open}
      onClose={() => setOpen(false)}
      kicker={companyName.toUpperCase()}
      title={editing ? 'RENAME DEPARTMENT' : 'NEW DEPARTMENT'}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setOpen(false)}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !name.trim()} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <Field label="NAME" required>
        <Input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') save()
          }}
        />
      </Field>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
        THE DEPARTMENT IS ALSO ADDED TO, RENAMED IN OR REMOVED FROM MASTER DATA › DEPARTMENT AUTOMATICALLY.
      </div>
    </Drawer>
  )
}

/** Only the Portal Super Admin can delete a department that still has assigned steps */
function DeleteDrawer({ m, isSuperAdmin }: Part & { isSuperAdmin: boolean }) {
  const { confirmDel: d, setConfirmDel, busy, remove } = m
  const of = (counts: Record<string, number>) => counts[d?.id ?? ''] || 0
  const steps = of(m.assigned)
  const people = of(m.members)
  const blocked = steps > 0
  return (
    <Drawer
      open={!!d}
      onClose={() => setConfirmDel(null)}
      kicker="DELETE DEPARTMENT"
      title={d?.name.toUpperCase() || ''}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setConfirmDel(null)}>
            CANCEL
          </Btn>
          {d && (!blocked || isSuperAdmin) && (
            <Btn color={C.red} disabled={busy} onClick={() => remove(d, blocked)}>
              {blocked ? 'OVERRIDE AND DELETE' : 'DELETE'}
            </Btn>
          )}
        </>
      }
    >
      <div style={{ fontFamily: exo, fontSize: 14, color: blocked ? C.amber : C.sec, lineHeight: 1.6 }}>
        {blocked
          ? `This department still has ${steps} step assignment(s). Overriding removes those assignments, and its ${people} member(s) are taken out of it (they keep their other departments).`
          : `Its ${people} member(s) are taken out of this department and keep their other departments. This cannot be undone.`}
      </div>
    </Drawer>
  )
}

function DeptList({ m, isSuperAdmin }: Part & { isSuperAdmin: boolean }) {
  if (m.loading) return <Waiting why={m.why} again={m.load} />
  if (!m.depts.length) return <Empty>NO DEPARTMENTS YET</Empty>
  return m.depts.map(d => <DeptRow key={d.id} m={m} d={d} isSuperAdmin={isSuperAdmin} />)
}

/**
 * Departments of one company, managed from the Companies page.
 * Portal Super Admin and Portal Admins can add, rename and delete for any company;
 * only the Super Admin can override a department that still has step assignments.
 * Each change is mirrored into the master-data DEPARTMENT table automatically.
 */
export default function CompanyDepartments(p: Props) {
  const { flash, node } = useToast()
  const m = useDepartments(p, flash)
  return (
    <>
      <Panel
        title={counted('DEPARTMENTS', m.depts.length, m.why)}
        right={
          <Btn small onClick={() => m.start(null)}>
            + NEW DEPARTMENT
          </Btn>
        }
      >
        <DeptList m={m} isSuperAdmin={p.isSuperAdmin} />
      </Panel>
      <NameDrawer m={m} companyName={p.companyName} />
      <DeleteDrawer m={m} isSuperAdmin={p.isSuperAdmin} />
      {node}
    </>
  )
}
