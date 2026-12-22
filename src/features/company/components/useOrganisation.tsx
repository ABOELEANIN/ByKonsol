'use client'
/**
 * Organisation: the company's departments → job functions → people, one department per row, each level collapsible,
 * with the same person actions as the user card in Users, plus a full hierarchy diagram.
 * The seven mandatory departments of a Portal Client cannot be renamed, switched off or deleted.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Badge, Btn, C, Select, errMsg, exo, mono, useToast } from '@/shared/ui/kit'
import { Chips, usePeopleAdmin, type Person, type Role } from './PeopleAdmin'
import { companyRows } from '@/infra/session/companies'
import {
  assignmentCounts,
  departmentAssignments,
  forceDelete,
  functionDelete,
  orgFunctionSave,
  orgReorder,
  orgRestoreDefaults,
  orgTree,
} from '../data/structure'
import { deleteDepartment, insertDepartment, updateDepartment } from '../data/tables'
import {
  Dept,
  Fn,
  FnForm,
  AssignedStep,
  Counts,
  NO_DEPT,
  NO_FN,
  MailboxChip,
  meta,
  plural,
  Toggle,
} from './OrganisationClientParts'

export function useOrganisation({
  myCompanyId,
  myCompanyName,
  myCompanyType = 'client',
  isPlatformAdmin,
  isSuperAdmin = false,
  viewerRole = null,
  viewerId = '',
}: {
  myCompanyId: string
  myCompanyName: string
  myCompanyType?: 'client' | 'stakeholder'
  isPlatformAdmin: boolean
  isSuperAdmin?: boolean
  viewerRole?: Role | null
  viewerId?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [companies, setCompanies] = useState<
    { id: string; name: string; company_type: string; is_platform: boolean }[]
  >([])
  const [companyId, setCompanyId] = useState(myCompanyId)
  const [depts, setDepts] = useState<Dept[]>([])
  const [fns, setFns] = useState<Fn[]>([])
  const [counts, setCounts] = useState<Record<string, Counts>>({})
  const [assigned, setAssigned] = useState<Record<string, AssignedStep[]>>({})
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [deptForm, setDeptForm] = useState<{ id: string | null; name: string } | null>(null)
  const [fnForm, setFnForm] = useState<FnForm | null>(null)
  const [confirm, setConfirm] = useState<{ id: string; name: string; detail: string } | null>(null)
  const [confirmDept, setConfirmDept] = useState<Dept | null>(null)
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<'dept' | 'reporting'>('dept')
  const [diagramOpen, setDiagramOpen] = useState(true)
  const [showRemoved, setShowRemoved] = useState(false)

  useEffect(() => {
    if (!isPlatformAdmin) return
    companyRows(supabase)
      .select('id,name,company_type,is_platform')
      .neq('account_type', 'none')
      .order('is_platform', { ascending: false })
      .order('name')
      .then(({ data }) => {
        const list = (data || []) as unknown as typeof companies
        setCompanies(list)
        // The platform company has no organisation of its own; start on the first client.
        if (list.find(c => c.id === myCompanyId)?.is_platform) {
          const first = list.find(c => !c.is_platform)
          if (first) setCompanyId(first.id)
        }
      })
  }, [supabase, isPlatformAdmin, myCompanyId])

  const company = companies.find(c => c.id === companyId)
  const companyName = company?.name || myCompanyName
  const companyType = (company?.company_type || myCompanyType) as 'client' | 'stakeholder'

  const loadOrg = useCallback(async () => {
    setLoading(true)
    const tree = await orgTree(supabase, { p_company: companyId })
    if (tree.error) {
      flash(errMsg(tree.error), false)
      setLoading(false)
      return
    }
    const d = (tree.data?.departments || []) as Dept[]
    setDepts(d)
    setFns((tree.data?.functions || []) as Fn[])
    const c: Record<string, Counts> = {}
    const a: Record<string, AssignedStep[]> = {}
    await Promise.all(
      d.map(async dep => {
        const [cnt, sa] = await Promise.all([
          assignmentCounts(supabase, { p_kind: 'department', p_id: dep.id }),
          departmentAssignments(supabase, { p_department: dep.id }),
        ])
        const row = cnt.data?.[0]
        c[dep.id] = { active: Number(row?.active_assignments || 0), open: Number(row?.open_work || 0) }
        a[dep.id] = (
          (sa.data || []) as unknown as {
            assignment_id: string
            step_name: string
            process_name: string
            client_company: string
          }[]
        ).map(r => ({
          id: r.assignment_id,
          step_name: r.step_name,
          process_name: r.process_name,
          client: r.client_company,
        }))
      }),
    )
    setCounts(c)
    setAssigned(a)
    setLoading(false)
  }, [supabase, companyId]) // eslint-disable-line react-hooks/exhaustive-deps

  const pa = usePeopleAdmin({
    supabase,
    companyId,
    companyType,
    viewerRole,
    viewerId,
    ownCompany: companyId === myCompanyId,
    depts: depts.map(d => ({ id: d.id, name: d.name })),
    fns: fns.map(f => ({ id: f.id, name: f.name })),
    flash,
    onChanged: loadOrg,
  })
  const loadPeople = pa.load
  useEffect(() => {
    loadOrg()
    loadPeople()
  }, [loadOrg, loadPeople])
  const reload = () => {
    loadOrg()
    loadPeople()
  }

  const live = pa.people.filter(p => !p.removed_at)
  const removed = pa.people.filter(p => p.removed_at)
  const deptsOf = (p: Person) => pa.userDepts[p.id] || []
  const fnsOf = (p: Person) => (p.function_ids || []).filter(id => fns.some(f => f.id === id))
  const holders = (fnId: string) => live.filter(p => (p.function_ids || []).includes(fnId))
  const deptItems = depts.map(d => ({ id: d.id, name: d.name }))
  const fnItems = fns.map(f => ({ id: f.id, name: f.name }))

  const isOpen = (k: string) => open[k] === true
  const flip = (k: string) => setOpen(o => ({ ...o, [k]: !o[k] }))

  /* ---------- department / function edits (unchanged behaviour) ---------- */
  const saveDept = async () => {
    if (!deptForm || !deptForm.name.trim()) return
    setBusy(true)
    const name = deptForm.name.trim()
    const { error } = deptForm.id
      ? await updateDepartment(supabase, deptForm.id, { name, updated_at: new Date().toISOString() })
      : await insertDepartment(supabase, {
          company_id: companyId,
          name,
          owned_by_manager_id: null,
          display_order: depts.length + 10,
        })
    setBusy(false)
    if (error) {
      flash(
        /duplicate|unique/i.test(error.message) ? `There is already a department called "${name}"` : errMsg(error),
        false,
      )
      return
    }
    setDeptForm(null)
    flash(deptForm.id ? 'Department renamed' : 'Department added')
    reload()
  }
  const toggleDept = async (d: Dept) => {
    const { error } = await updateDepartment(supabase, d.id, {
      is_active: !d.is_active,
      updated_at: new Date().toISOString(),
    })
    if (error) flash(errMsg(error), false)
    else loadOrg()
  }
  const removeDept = async (d: Dept, force: boolean) => {
    setBusy(true)
    const res = force
      ? await forceDelete(supabase, { p_kind: 'department', p_id: d.id })
      : await deleteDepartment(supabase, d.id)
    setBusy(false)
    setConfirmDept(null)
    if (res.error) flash(errMsg(res.error), false)
    else {
      flash('Department deleted')
      reload()
    }
  }
  const saveFn = async () => {
    if (!fnForm || !fnForm.name.trim()) return
    setBusy(true)
    const { error } = await orgFunctionSave(supabase, {
      p_company: companyId,
      p_id: fnForm.id,
      p_name: fnForm.name.trim(),
      p_department: fnForm.department_id === NO_DEPT ? null : fnForm.department_id,
      p_module_code: fnForm.module_code.trim() || null,
      p_is_active: fnForm.is_active,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setFnForm(null)
    flash(fnForm.id ? 'Function saved' : 'Function added')
    loadOrg()
  }
  const toggleFn = async (f: Fn) => {
    const { error } = await orgFunctionSave(supabase, {
      p_company: companyId,
      p_id: f.id,
      p_name: f.name,
      p_department: f.department_id,
      p_module_code: f.module_code,
      p_is_active: !f.is_active,
    })
    if (error) flash(errMsg(error), false)
    else loadOrg()
  }
  const move = async (kind: 'department' | 'function', list: { id: string }[], index: number, dir: -1 | 1) => {
    const j = index + dir
    if (j < 0 || j >= list.length) return
    const ids = list.map(x => x.id)
    ;[ids[index], ids[j]] = [ids[j], ids[index]]
    const { error } = await orgReorder(supabase, { p_company: companyId, p_kind: kind, p_ids: ids })
    if (error) flash(errMsg(error), false)
    else loadOrg()
  }
  const deleteFn = async () => {
    if (!confirm) return
    setBusy(true)
    const { error } = await functionDelete(supabase, { p_id: confirm.id })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setConfirm(null)
    flash('Function deleted')
    reload()
  }
  const restore = async () => {
    setBusy(true)
    const { data, error } = await orgRestoreDefaults(supabase, { p_company: companyId })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const d = data?.departments_added || 0,
      f = data?.functions_added || 0
    flash(
      d || f
        ? `Added ${d} department${d === 1 ? '' : 's'} and ${f} function${f === 1 ? '' : 's'}`
        : 'Nothing was missing',
    )
    loadOrg()
  }

  /* ---------- groups ---------- */
  const orphanFns = fns.filter(f => !f.department_id || !depts.find(d => d.id === f.department_id))
  const unplaced = live.filter(p => deptsOf(p).length === 0 && fnsOf(p).length === 0)
  const groups: { dept: Dept | null; key: string; items: Fn[] }[] = [
    ...depts.map(d => ({ dept: d, key: d.id, items: fns.filter(f => f.department_id === d.id) })),
    ...(orphanFns.length || unplaced.length ? [{ dept: null, key: NO_DEPT, items: orphanFns }] : []),
  ]
  const deptOptions = [
    ...deptItems.map(d => ({ value: d.id, label: d.name })),
    { value: NO_DEPT, label: 'No department' },
  ]
  const delCounts = confirmDept ? counts[confirmDept.id] || { active: 0, open: 0 } : { active: 0, open: 0 }
  const allKeys = () => [
    ...groups.map(g => g.key),
    ...groups.flatMap(g => [...g.items.map(f => `${g.key}/${f.id}`), `${g.key}/${NO_FN}`]),
  ]

  /* ---------- a person, collapsible, with the Users card actions ---------- */
  const PersonRow = ({
    p,
    k,
    onDetach,
    detachTip,
  }: {
    p: Person
    k: string
    onDetach?: () => void
    detachTip?: string
  }) => {
    const o = isOpen(k)
    const editable = pa.canChange(p)
    return (
      <div
        style={{
          borderTop: `1px solid ${C.border}`,
          padding: '7px 0 7px 2px',
          opacity: p.is_active || p.removed_at ? 1 : 0.6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Toggle open={o} onClick={() => flip(k)} label={p.full_name} />
          <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.text }}>{p.full_name}</span>
          {p.is_protected && (
            <span style={{ color: C.purple, fontSize: 12 }} title="Protected account">
              ◆
            </span>
          )}
          {pa.roleBadge(p.portal_role)}
          <Badge color={p.removed_at ? C.red : p.is_active ? C.green : C.faint}>
            {p.removed_at ? 'REMOVED' : p.is_active ? 'ACTIVE' : 'INACTIVE'}
          </Badge>
          {!o && (
            <span style={meta}>
              {p.username || p.email} · MANAGER: {pa.personName(p.manager_id)}
            </span>
          )}
          <span style={{ flex: 1 }} />
          {onDetach && editable && (
            <button
              type="button"
              onClick={onDetach}
              title={detachTip}
              style={{
                background: 'none',
                border: 'none',
                color: C.faint,
                cursor: 'pointer',
                fontFamily: mono,
                fontSize: 12,
              }}
            >
              TAKE OUT
            </button>
          )}
        </div>
        {o && (
          <div style={{ margin: '8px 0 2px 24px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <div>
                <div style={meta}>USERNAME</div>
                <div style={{ fontFamily: mono, fontSize: 13, color: C.sec, marginTop: 3 }}>
                  {p.username || p.email}
                </div>
              </div>
              <div>
                <div style={meta}>DEPARTMENTS</div>
                <div style={{ marginTop: 3 }}>
                  <Chips
                    items={deptItems}
                    value={deptsOf(p)}
                    editable={editable}
                    onAdd={id => pa.addDepartment(p.id, id)}
                    onRemove={id => pa.removeDepartment(p.id, id)}
                  />
                </div>
              </div>
              <div>
                <div style={meta}>FUNCTIONS</div>
                <div style={{ marginTop: 3 }}>
                  <Chips
                    items={fnItems}
                    value={fnsOf(p)}
                    editable={editable}
                    onAdd={id => pa.setFunctions(p, [...(p.function_ids || []), id])}
                    onRemove={id =>
                      pa.setFunctions(
                        p,
                        (p.function_ids || []).filter(x => x !== id),
                      )
                    }
                  />
                </div>
              </div>
              <div>
                <div style={meta}>MANAGER</div>
                <div style={{ marginTop: 3 }}>
                  {editable ? (
                    <Select
                      value={p.manager_id || ''}
                      onChange={v => pa.setManager(p.id, v)}
                      placeholder="Top Management"
                      options={pa.managerOptions(p.id)}
                      style={{ padding: '4px 8px', fontSize: 13, minWidth: 160 }}
                    />
                  ) : (
                    <span style={{ fontSize: 13, color: C.sec }}>{pa.personName(p.manager_id)}</span>
                  )}
                </div>
              </div>
            </div>
            {pa.actions(p)}
          </div>
        )}
      </div>
    )
  }

  /* ---------- one function, collapsible, with its people ---------- */
  const FunctionBlock = ({ g, f, fi }: { g: { dept: Dept | null; key: string; items: Fn[] }; f: Fn; fi: number }) => {
    const k = `${g.key}/${f.id}`
    const o = isOpen(k)
    const ppl = holders(f.id)
    const candidates = live.filter(p => p.is_active && !(p.function_ids || []).includes(f.id) && pa.canChange(p))
    return (
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 10px', marginTop: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Toggle open={o} onClick={() => flip(k)} label={f.name} />
          <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: f.is_active ? C.text : C.faint }}>
            {f.name}
          </span>
          {f.module_code && <span style={{ fontFamily: mono, fontSize: 12, color: C.blue }}>{f.module_code}</span>}
          {!f.is_active && <Badge color={C.muted}>OFF</Badge>}
          <span style={meta}>
            {plural(ppl.length, 'MEMBER')} · {plural(f.steps, 'ASSIGNED STEP')}
          </span>
          <MailboxChip m={f.mailbox} />
          {!f.mailbox && (
            <a href={`/email-setup#fn-${f.id}`} style={{ fontFamily: mono, fontSize: 12, color: C.blue }}>
              CONNECT
            </a>
          )}
          <span style={{ flex: 1 }} />
          <Btn
            small
            variant="ghost"
            color={C.sec}
            disabled={fi === 0 || !g.dept}
            onClick={() => move('function', g.items, fi, -1)}
            title="Move up"
          >
            ↑
          </Btn>
          <Btn
            small
            variant="ghost"
            color={C.sec}
            disabled={fi >= g.items.length - 1 || !g.dept}
            onClick={() => move('function', g.items, fi, 1)}
            title="Move down"
          >
            ↓
          </Btn>
          <Btn
            small
            variant="ghost"
            color={C.sec}
            onClick={() =>
              setFnForm({
                id: f.id,
                name: f.name,
                department_id: f.department_id && depts.find(x => x.id === f.department_id) ? f.department_id : NO_DEPT,
                module_code: f.module_code || '',
                is_active: f.is_active,
              })
            }
          >
            EDIT
          </Btn>
          <Btn small variant="ghost" color={f.is_active ? C.amber : C.green} onClick={() => toggleFn(f)}>
            {f.is_active ? 'OFF' : 'ON'}
          </Btn>
          <Btn
            small
            variant="ghost"
            color={C.red}
            disabled={f.steps > 0}
            title={f.steps ? 'Reassign its steps first' : 'Delete'}
            onClick={() =>
              setConfirm({
                id: f.id,
                name: f.name,
                detail:
                  [
                    ppl.length ? `${ppl.length} person(s) lose this function.` : '',
                    f.mailbox
                      ? `Its shared mailbox ${f.mailbox.email} is disconnected and its emails removed from ByKonsol.`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ') || 'Nobody uses it yet.',
              })
            }
          >
            DELETE
          </Btn>
        </div>
        {o && (
          <div style={{ margin: '6px 0 0 22px' }}>
            {ppl.length === 0 && (
              <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: '4px 0' }}>
                Nobody has this function yet.
              </div>
            )}
            {ppl.map(p => (
              <PersonRow
                key={p.id}
                p={p}
                k={`${k}/${p.id}`}
                onDetach={() =>
                  pa.setFunctions(
                    p,
                    (p.function_ids || []).filter(x => x !== f.id),
                    `${p.full_name} taken out of ${f.name}`,
                  )
                }
                detachTip={`Take ${p.full_name} out of ${f.name}`}
              />
            ))}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
              {candidates.length > 0 && (
                <Select
                  value=""
                  onChange={v => {
                    const p = live.find(x => x.id === v)
                    if (p) pa.addToFunction(p, f.id, g.dept?.id || null)
                  }}
                  placeholder="+ add a person to this function…"
                  options={candidates.map(p => ({ value: p.id, label: p.full_name }))}
                  style={{ padding: '5px 8px', fontSize: 13, minWidth: 260 }}
                />
              )}
              {pa.grantable.length > 0 && (
                <Btn
                  small
                  variant="ghost"
                  color={C.blue}
                  onClick={() => pa.openAdd({ deptId: g.dept?.id, fnId: f.id })}
                >
                  + NEW PERSON
                </Btn>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  /* ---------- diagram ---------- */
  const nodeName = (t: string, color = C.text) => (
    <div style={{ fontFamily: exo, fontWeight: 700, fontSize: 13, color }}>{t}</div>
  )
  const DeptDiagram = () => (
    <div className="byk-tree" tabIndex={0}>
      <ul>
        <li>
          <div className="byk-node" style={{ borderColor: C.blue, textAlign: 'center' }}>
            {nodeName(companyName)}
            <div style={meta}>{plural(live.length, 'PERSON')}</div>
          </div>
          {groups.length > 0 && (
            <ul>
              {groups.map(g => {
                const d = g.dept
                const ppl = d ? live.filter(p => deptsOf(p).includes(d.id)) : unplaced
                const noFn = d ? ppl.filter(p => !g.items.some(f => (p.function_ids || []).includes(f.id))) : unplaced
                return (
                  <li key={g.key}>
                    <div
                      className="byk-node"
                      style={{
                        borderColor: d?.is_mandatory ? C.blue : undefined,
                        opacity: d && !d.is_active ? 0.5 : 1,
                      }}
                    >
                      {nodeName(d ? `${d.is_mandatory ? '🔒 ' : ''}${d.name}` : 'Not in a department')}
                      <div style={meta}>
                        {plural(g.items.length, 'FUNCTION')} · {plural(ppl.length, 'MEMBER')}
                      </div>
                    </div>
                    {(g.items.length > 0 || noFn.length > 0) && (
                      <div className="byk-stack">
                        {g.items.map(f => {
                          const hs = holders(f.id)
                          return (
                            <div key={f.id} className="byk-node" style={{ opacity: f.is_active ? 1 : 0.5 }}>
                              <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 12, color: C.blue }}>
                                {f.name}
                                {f.module_code ? ` · ${f.module_code}` : ''}
                              </div>
                              {hs.length === 0 ? (
                                <div style={{ ...meta, fontSize: 11 }}>NOBODY YET</div>
                              ) : (
                                hs.map(p => (
                                  <div
                                    key={p.id}
                                    style={{ fontSize: 12, color: p.is_active ? C.sec : C.faint, marginTop: 2 }}
                                  >
                                    • {p.full_name}
                                  </div>
                                ))
                              )}
                            </div>
                          )
                        })}
                        {noFn.length > 0 && (
                          <div className="byk-node" style={{ borderStyle: 'dashed' }}>
                            <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 12, color: C.faint }}>
                              No function
                            </div>
                            {noFn.map(p => (
                              <div key={p.id} style={{ fontSize: 12, color: C.sec, marginTop: 2 }}>
                                • {p.full_name}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </li>
      </ul>
    </div>
  )
  const ReportingDiagram = () => {
    const ids = new Set(live.map(p => p.id))
    const kids = (id: string) =>
      live.filter(p => p.manager_id === id).sort((a, b) => a.full_name.localeCompare(b.full_name))
    const roots = live
      .filter(p => !p.manager_id || !ids.has(p.manager_id))
      .sort((a, b) => a.full_name.localeCompare(b.full_name))
    const seen = new Set<string>()
    const Item = ({ p }: { p: Person }): ReactNode => {
      if (seen.has(p.id)) return null
      seen.add(p.id)
      const ks = kids(p.id)
      const where = [
        deptsOf(p)
          .map(id => depts.find(d => d.id === id)?.name)
          .filter(Boolean)
          .join(', '),
        fnsOf(p)
          .map(id => fns.find(f => f.id === id)?.name)
          .filter(Boolean)
          .join(', '),
      ]
        .filter(Boolean)
        .join(' · ')
      return (
        <li key={p.id}>
          <div className="byk-node" style={{ opacity: p.is_active ? 1 : 0.5 }}>
            {nodeName(p.full_name)}
            <div style={{ marginTop: 3 }}>{pa.roleBadge(p.portal_role)}</div>
            {where && <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{where}</div>}
          </div>
          {ks.length > 0 && (
            <ul>
              {ks.map(k => (
                <Item key={k.id} p={k} />
              ))}
            </ul>
          )}
        </li>
      )
    }
    return (
      <div className="byk-tree" tabIndex={0}>
        <ul>
          <li>
            <div className="byk-node" style={{ borderColor: C.blue, textAlign: 'center' }}>
              {nodeName('Top Management')}
              <div style={meta}>{companyName}</div>
            </div>
            {roots.length > 0 && (
              <ul>
                {roots.map(r => (
                  <Item key={r.id} p={r} />
                ))}
              </ul>
            )}
          </li>
        </ul>
      </div>
    )
  }

  return {
    isPlatformAdmin,
    isSuperAdmin,
    node,
    companies,
    companyId,
    setCompanyId,
    depts,
    fns,
    counts,
    assigned,
    loading,
    setOpen,
    deptForm,
    setDeptForm,
    fnForm,
    setFnForm,
    confirm,
    setConfirm,
    confirmDept,
    setConfirmDept,
    busy,
    view,
    setView,
    diagramOpen,
    setDiagramOpen,
    showRemoved,
    setShowRemoved,
    companyName,
    pa,
    live,
    removed,
    deptsOf,
    isOpen,
    flip,
    saveDept,
    toggleDept,
    removeDept,
    saveFn,
    move,
    deleteFn,
    restore,
    unplaced,
    groups,
    deptOptions,
    delCounts,
    allKeys,
    PersonRow,
    FunctionBlock,
    DeptDiagram,
    ReportingDiagram,
  }
}
export type OrgM = ReturnType<typeof useOrganisation>
