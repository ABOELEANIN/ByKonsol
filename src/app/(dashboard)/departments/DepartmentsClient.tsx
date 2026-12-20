'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Badge, Btn, C, Drawer, Empty, Field, Input, PageHeader, Panel, Select, Td, Th, errMsg, exo, mono, useToast } from '@/components/ui/kit'

interface Dept { id: string; name: string; is_default: boolean; is_mandatory: boolean; owned_by_manager_id: string | null }
interface Member { id: string; full_name: string; is_active: boolean; depts: string[]; fns: string[] }
interface AssignedStep { id: string; step_name: string; process_name: string; client: string }
interface Counts { active: number; open: number }

export default function DepartmentsClient({ myCompanyId, myCompanyName, isPlatformAdmin, isSuperAdmin, myId }: {
  myCompanyId: string; myCompanyName: string; isPlatformAdmin: boolean; isSuperAdmin: boolean; myId: string
}) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [companyId, setCompanyId] = useState(myCompanyId)
  const [companies, setCompanies] = useState<{ id: string; name: string; company_type: string }[]>([])
  const [depts, setDepts] = useState<Dept[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [fnNames, setFnNames] = useState<Record<string, string>>({})
  const [counts, setCounts] = useState<Record<string, Counts>>({})
  const [assigned, setAssigned] = useState<Record<string, AssignedStep[]>>({})
  const [edit, setEdit] = useState<Dept | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [confirmDel, setConfirmDel] = useState<Dept | null>(null)
  const [addFor, setAddFor] = useState<string>('')

  useEffect(() => {
    if (!isPlatformAdmin) return
    supabase.from('companies').select('id,name,company_type').neq('account_type', 'none').order('is_platform', { ascending: false }).order('name', { ascending: true }).then(({ data }) => setCompanies((data || []) as any))
  }, [isPlatformAdmin])

  const load = useCallback(async () => {
    const [d, u] = await Promise.all([
      supabase.from('departments').select('id,name,is_default,is_mandatory,owned_by_manager_id').eq('company_id', companyId).order('is_mandatory', { ascending: false }).order('display_order').order('is_default', { ascending: false }).order('name'),
      supabase.from('users').select('id,full_name,is_active,function_ids').eq('tenant_id', companyId).is('removed_at', null).order('full_name'),
    ])
    const list = (d.data || []) as Dept[]
    setDepts(list)
    const users = (u.data || []) as { id: string; full_name: string; is_active: boolean; function_ids: string[] | null }[]
    const { data: ud } = users.length
      ? await supabase.from('user_departments').select('user_id,department_id').in('user_id', users.map(x => x.id))
      : { data: [] as any[] }
    const { data: fl } = await supabase.from('functions').select('id,name').eq('company_id', companyId)
    setFnNames(Object.fromEntries(((fl || []) as any[]).map(f => [f.id, f.name])))
    setMembers(users.map(x => {
      const mine = ((ud || []) as any[]).filter(r => r.user_id === x.id)
      return { ...x, depts: mine.map(r => r.department_id), fns: x.function_ids || [] }
    }))
    const c: Record<string, Counts> = {}
    const a: Record<string, AssignedStep[]> = {}
    await Promise.all(list.map(async dep => {
      const { data } = await supabase.rpc('assignment_counts', { p_kind: 'department', p_id: dep.id })
      const row = (data as any[])?.[0]
      c[dep.id] = { active: Number(row?.active_assignments || 0), open: Number(row?.open_work || 0) }
      const { data: sa } = await supabase.rpc('fn_department_assignments', { p_department: dep.id })
      a[dep.id] = ((sa || []) as any[]).map(r => ({ id: r.assignment_id, step_name: r.step_name, process_name: r.process_name, client: r.client_company }))
    }))
    setCounts(c); setAssigned(a)
  }, [companyId])
  useEffect(() => { load() }, [load])

  async function save() {
    const n = name.trim()
    if (!n) return
    const res = edit
      ? await supabase.from('departments').update({ name: n, updated_at: new Date().toISOString() }).eq('id', edit.id)
      : await supabase.from('departments').insert({ company_id: companyId, name: n, owned_by_manager_id: companyId === myCompanyId ? myId : null })
    if (res.error) { flash(res.error.message.includes('departments_company_id_name_key') ? 'A department with that name already exists' : errMsg(res.error), false); return }
    flash(edit ? 'Department renamed' : 'Department created')
    setEdit(null); setCreating(false); setName(''); load()
  }

  async function remove(dep: Dept, force: boolean) {
    const res = force
      ? await supabase.rpc('fn_force_delete', { p_kind: 'department', p_id: dep.id })
      : await supabase.from('departments').delete().eq('id', dep.id)
    if (res.error) flash(errMsg(res.error), false); else { flash('Department deleted'); load() }
    setConfirmDel(null)
  }

  async function addMember(userId: string, deptId: string) {
    const { error } = await supabase.rpc('fn_user_department_add', { p_user: userId, p_department: deptId })
    if (error) flash(errMsg(error), false); else load()
  }
  async function removeMember(userId: string, deptId: string) {
    const { error } = await supabase.rpc('fn_user_department_remove', { p_user: userId, p_department: deptId })
    if (error) flash(errMsg(error), false); else load()
  }

  const companyName = companies.find(c => c.id === companyId)?.name || myCompanyName

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader kicker={companyName.toUpperCase()} title="DEPARTMENTS" sub="STEPS ARE ASSIGNED TO DEPARTMENTS — ANY MEMBER CAN ACTION THEM"
        right={<div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {isPlatformAdmin && (
            <Select value={companyId} onChange={setCompanyId} style={{ width: 260 }}
              options={companies.map(c => ({ value: c.id, label: c.name, group: c.company_type === 'client' ? 'CLIENTS' : 'PARTNERS' }))} />
          )}
          <Btn onClick={() => { setName(''); setEdit(null); setCreating(true) }}>+ NEW DEPARTMENT</Btn>
        </div>} />

      {depts.length === 0 ? <Panel><Empty>NO DEPARTMENTS YET</Empty></Panel> : (
        <div className="byk-grid3" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14, width: '100%' }}>
          {depts.map(dep => {
            const mem = members.filter(m => m.depts.includes(dep.id))
            const cnt = counts[dep.id] || { active: 0, open: 0 }
            const blocked = cnt.active > 0
            return (
              <Panel key={dep.id} id={dep.id}>
                <div style={{ padding: '14px 16px', borderBottom: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span style={{ fontFamily: exo, fontWeight: 700, fontSize: 14, color: C.text }}>{dep.name}</span>
                      {dep.is_mandatory ? <Badge color={C.blue}>MANDATORY</Badge> : dep.is_default && <Badge color={C.orange}>DEFAULT</Badge>}
                    </div>
                    <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginTop: 4, letterSpacing: '0.03em' }}>
                      {mem.length} MEMBER{mem.length !== 1 ? 'S' : ''} · <span style={{ color: blocked ? C.blue : C.muted }}>{cnt.active} ASSIGNED STEP{cnt.active !== 1 ? 'S' : ''}</span> · {cnt.open} OPEN
                    </div>
                  </div>
                  {!dep.is_mandatory && <Btn small variant="ghost" color={C.sec} onClick={() => { setEdit(dep); setName(dep.name); setCreating(true) }}>RENAME</Btn>}
                  {dep.is_mandatory
                    ? <span title="Mandatory for every portal client: it cannot be deleted or renamed" style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>🔒</span>
                    : <Btn small variant="ghost" color={C.red} onClick={() => setConfirmDel(dep)}
                    disabled={blocked && !isSuperAdmin} title={blocked ? `Blocked: ${cnt.active} active assignment(s)` : 'Delete'}>DELETE</Btn>}
                </div>
                <div style={{ padding: '10px 16px' }}>
                  {mem.length === 0 ? <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, padding: '4px 0' }}>NO MEMBERS</div> : mem.map(m => (
                    <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0' }}>
                      <span style={{ fontFamily: exo, fontSize: 13, color: m.is_active ? C.sec : C.faint }}>{m.full_name}{m.fns.length > 0 && <span style={{ color: C.blue, fontSize: 12 }}> · {m.fns.map(f => fnNames[f]).filter(Boolean).join(', ')}</span>}{m.depts.length > 1 && <span style={{ color: C.faint, fontSize: 12 }}> · also in {m.depts.length - 1} other</span>}</span>
                      <button onClick={() => removeMember(m.id, dep.id)} style={{ background: 'none', border: 'none', color: C.faint, cursor: 'pointer', fontFamily: mono, fontSize: 12 }}>REMOVE</button>
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <Select value={addFor === dep.id ? '' : ''} onChange={v => { if (v) { setAddFor(dep.id); addMember(v, dep.id) } }} placeholder="+ add member…"
                      options={members.filter(m => !m.depts.includes(dep.id) && m.is_active).map(m => ({ value: m.id, label: m.full_name }))}
                      style={{ padding: '5px 8px', fontSize: 13 }} />
                  </div>
                </div>
                {(assigned[dep.id] || []).length > 0 && (
                  <div style={{ borderTop: `1px solid ${C.border}`, padding: '10px 16px' }}>
                    <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em', marginBottom: 6 }}>ASSIGNED STEPS</div>
                    {assigned[dep.id].map(s => (
                      <div key={s.id} style={{ fontFamily: exo, fontSize: 13, color: C.sec, padding: '2px 0' }}>
                        {s.step_name} <span style={{ color: C.faint }}>· {s.process_name}{s.client && s.client !== companyName ? ` · ${s.client}` : ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            )
          })}
        </div>
      )}

      <Drawer open={creating} onClose={() => setCreating(false)} kicker={companyName.toUpperCase()} title={edit ? 'RENAME DEPARTMENT' : 'NEW DEPARTMENT'}
        footer={<><Btn variant="ghost" color={C.muted} onClick={() => setCreating(false)}>CANCEL</Btn><Btn disabled={!name.trim()} onClick={save}>SAVE</Btn></>}>
        <Field label="NAME" required><Input autoFocus value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save() }} /></Field>
      </Drawer>

      <Drawer open={!!confirmDel} onClose={() => setConfirmDel(null)} kicker="DELETE DEPARTMENT" title={confirmDel?.name.toUpperCase() || ''}
        footer={<>
          <Btn variant="ghost" color={C.muted} onClick={() => setConfirmDel(null)}>CANCEL</Btn>
          {confirmDel && (counts[confirmDel.id]?.active || 0) > 0
            ? isSuperAdmin && <Btn color={C.red} onClick={() => remove(confirmDel, true)}>OVERRIDE AND DELETE</Btn>
            : <Btn color={C.red} onClick={() => confirmDel && remove(confirmDel, false)}>DELETE</Btn>}
        </>}>
        {confirmDel && (counts[confirmDel.id]?.active || 0) > 0 ? (
          <>
            <div style={{ fontFamily: exo, fontSize: 14, color: C.amber, lineHeight: 1.6 }}>
              This department has {counts[confirmDel.id].active} active step assignment(s) and {counts[confirmDel.id].open} open step(s).
              Deleting it is blocked until they are cleared. As Super Admin you can override: the assignments below are removed and members are taken out of this department (they keep their other departments).
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><Th>STEP</Th><Th>PROCESS</Th><Th>CLIENT</Th></tr></thead>
              <tbody>{(assigned[confirmDel.id] || []).map(s => <tr key={s.id}><Td>{s.step_name}</Td><Td>{s.process_name}</Td><Td>{s.client}</Td></tr>)}</tbody>
            </table>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>MEMBERS AFFECTED: {members.filter(m => m.depts.includes(confirmDel.id)).map(m => m.full_name).join(', ') || 'NONE'}</div>
          </>
        ) : (
          <div style={{ fontFamily: exo, fontSize: 14, color: C.sec }}>No active assignments. Members are taken out of this department and keep their other departments.</div>
        )}
      </Drawer>
      {node}
    </div>
  )
}
