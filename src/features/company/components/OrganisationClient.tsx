'use client'
/**
 * Organisation: the company's departments → job functions → people, one department per row, each level collapsible,
 * with the same person actions as the user card in Users, plus a full hierarchy diagram.
 * The seven mandatory departments of a Portal Client cannot be renamed, switched off or deleted.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { PlusBox } from '@/shared/ui/Collapse'
import {
  Badge,
  Btn,
  C,
  Drawer,
  Empty,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  Td,
  Th,
  errMsg,
  exo,
  mono,
  useToast,
} from '@/shared/ui/kit'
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

type Dept = {
  id: string
  name: string
  is_active: boolean
  display_order: number | null
  is_default: boolean
  is_mandatory?: boolean
}
type Mailbox = { email: string; provider: string; status: string; active: boolean; last_synced_at: string | null }
type Fn = {
  id: string
  name: string
  department_id: string | null
  module_code: string | null
  is_active: boolean
  display_order: number | null
  people: number
  steps: number
  mailbox: Mailbox | null
}
type FnForm = { id: string | null; name: string; department_id: string; module_code: string; is_active: boolean }
type AssignedStep = { id: string; step_name: string; process_name: string; client: string }
type Counts = { active: number; open: number }

const NO_DEPT = '__none__'
const NO_FN = '__nofn__'
const LOCK_TIP = 'Mandatory for every Portal Client: it cannot be renamed, switched off or deleted'

function MailboxChip({ m }: { m: Mailbox | null }) {
  if (!m) return <Badge color={C.muted}>NO MAILBOX</Badge>
  if (!m.active) return <Badge color={C.muted}>MAILBOX OFF · {m.email}</Badge>
  if (m.status === 'error') return <Badge color={C.red}>MAILBOX ERROR · {m.email}</Badge>
  if (m.status === 'ok') return <Badge color={C.green}>✓ {m.email}</Badge>
  return <Badge color={C.amber}>CONNECTING · {m.email}</Badge>
}

const meta: React.CSSProperties = { fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 'S'}`

function Toggle({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
      title={open ? 'Collapse' : 'Expand'}
      style={{
        background: 'none',
        border: 'none',
        color: C.sec,
        cursor: 'pointer',
        padding: 0,
        lineHeight: 0,
        display: 'inline-flex',
        flexShrink: 0,
      }}
    >
      <PlusBox open={open} />
    </button>
  )
}

/* ---------- Hierarchy diagram ---------- */
const TREE_CSS = `
.byk-tree{overflow:auto;padding:8px 4px 16px}
.byk-tree ul{position:relative;display:flex;justify-content:center;margin:0;padding:18px 0 0}
.byk-tree li{list-style:none;position:relative;padding:18px 6px 0;display:flex;flex-direction:column;align-items:center}
.byk-tree li::before,.byk-tree li::after{content:'';position:absolute;top:0;right:50%;width:50%;height:18px;border-top:1px solid var(--byk-line)}
.byk-tree li::after{right:auto;left:50%;border-left:1px solid var(--byk-line)}
.byk-tree li:only-child::before,.byk-tree li:only-child::after{display:none}
.byk-tree li:only-child{padding-top:0}
.byk-tree li:first-child::before,.byk-tree li:last-child::after{border:0 none}
.byk-tree li:last-child::before{border-right:1px solid var(--byk-line);border-radius:0 5px 0 0}
.byk-tree li:first-child::after{border-radius:5px 0 0 0}
.byk-tree ul ul::before{content:'';position:absolute;top:0;left:50%;height:18px;border-left:1px solid var(--byk-line)}
.byk-tree>ul{padding-top:0}
.byk-node{border:1px solid var(--byk-line);border-radius:6px;padding:7px 10px;background:var(--byk-surface);min-width:120px;max-width:230px;text-align:left}
.byk-stack{display:flex;flex-direction:column;gap:8px;margin-top:0;padding-top:14px;border-left:0;position:relative;align-items:stretch}
.byk-stack::before{content:'';position:absolute;top:0;left:50%;height:14px;border-left:1px solid var(--byk-line)}
`

export default function OrganisationClient({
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
      .then(({ data }: any) => {
        const list = (data || []) as any[]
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
        a[dep.id] = ((sa.data || []) as any[]).map(r => ({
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

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <style dangerouslySetInnerHTML={{ __html: TREE_CSS }} />
      {node}
      <PageHeader
        kicker={companyName.toUpperCase()}
        title="Organisation"
        sub="Departments, their job functions and the people in each. Steps are assigned to departments; any member can action them."
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {isPlatformAdmin && companies.length > 0 && (
              <Select
                value={companyId}
                onChange={v => v && setCompanyId(v)}
                style={{ minWidth: 200 }}
                options={companies
                  .filter(c => !c.is_platform)
                  .map(c => ({
                    value: c.id,
                    label: c.name,
                    group: c.company_type === 'client' ? 'CLIENTS' : 'PARTNERS',
                  }))}
              />
            )}
            <Btn
              variant="ghost"
              onClick={restore}
              disabled={busy}
              title="Put back any default departments and functions that are missing"
            >
              RESTORE DEFAULTS
            </Btn>
            {pa.grantable.length > 0 && (
              <Btn variant="ghost" color={C.blue} onClick={() => pa.openAdd()}>
                + PERSON
              </Btn>
            )}
            <Btn onClick={() => setDeptForm({ id: null, name: '' })}>+ DEPARTMENT</Btn>
          </div>
        }
      />

      {/* Diagram */}
      <Panel
        title="HIERARCHY"
        right={
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <Btn
              small
              variant={view === 'dept' ? 'solid' : 'ghost'}
              color={C.blue}
              onClick={() => {
                setView('dept')
                setDiagramOpen(true)
              }}
            >
              BY DEPARTMENT
            </Btn>
            <Btn
              small
              variant={view === 'reporting' ? 'solid' : 'ghost'}
              color={C.blue}
              onClick={() => {
                setView('reporting')
                setDiagramOpen(true)
              }}
            >
              REPORTING LINES
            </Btn>
            <Btn small variant="ghost" color={C.muted} onClick={() => setDiagramOpen(o => !o)}>
              {diagramOpen ? 'HIDE' : 'SHOW'}
            </Btn>
          </div>
        }
      >
        {diagramOpen &&
          (loading && depts.length === 0 ? (
            <Empty>LOADING…</Empty>
          ) : view === 'dept' ? (
            <DeptDiagram />
          ) : (
            <ReportingDiagram />
          ))}
      </Panel>

      {/* List */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          margin: '18px 0 8px',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={meta}>
          {plural(depts.length, 'DEPARTMENT')} · {plural(fns.length, 'FUNCTION')} · {plural(live.length, 'PERSON')}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {removed.length > 0 && (
            <Btn small variant="ghost" color={C.muted} onClick={() => setShowRemoved(v => !v)}>
              {showRemoved ? 'HIDE' : 'SHOW'} REMOVED ({removed.length})
            </Btn>
          )}
          <Btn
            small
            variant="ghost"
            color={C.muted}
            onClick={() => setOpen(Object.fromEntries(allKeys().map(k => [k, true])))}
          >
            EXPAND ALL
          </Btn>
          <Btn small variant="ghost" color={C.muted} onClick={() => setOpen({})}>
            COLLAPSE ALL
          </Btn>
        </div>
      </div>

      {loading && depts.length === 0 ? (
        <Panel>
          <Empty>LOADING…</Empty>
        </Panel>
      ) : groups.length === 0 ? (
        <Panel>
          <Empty>NO DEPARTMENTS YET · ADD ONE OR USE RESTORE DEFAULTS</Empty>
        </Panel>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {groups.map((g, gi) => {
            const o = isOpen(g.key)
            const d = g.dept
            const mem = d ? live.filter(p => deptsOf(p).includes(d.id)) : unplaced
            const noFn = d ? mem.filter(p => !g.items.some(f => (p.function_ids || []).includes(f.id))) : unplaced
            const cnt = d ? counts[d.id] || { active: 0, open: 0 } : { active: 0, open: 0 }
            const locked = !!d?.is_mandatory
            const blocked = cnt.active > 0
            const nfKey = `${g.key}/${NO_FN}`
            return (
              <Panel key={g.key} id={d?.id}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 14px',
                    borderBottom: o ? `1px solid ${C.border}` : 'none',
                    flexWrap: 'wrap',
                  }}
                >
                  <Toggle open={o} onClick={() => flip(g.key)} label={d ? d.name : 'Not in a department'} />
                  <span
                    style={{
                      fontFamily: exo,
                      fontWeight: 700,
                      fontSize: 15,
                      color: d && !d.is_active ? C.faint : C.text,
                    }}
                  >
                    {d ? d.name : 'Not in a department'}
                  </span>
                  {locked ? (
                    <span title={LOCK_TIP}>
                      <Badge color={C.blue}>🔒 MANDATORY</Badge>
                    </span>
                  ) : (
                    d?.is_default && <Badge color={C.orange}>DEFAULT</Badge>
                  )}
                  {d && !d.is_active && <Badge color={C.muted}>SWITCHED OFF</Badge>}
                  <span style={meta}>
                    {plural(g.items.length, 'FUNCTION')} · {plural(mem.length, 'MEMBER')}
                    {d && (
                      <>
                        {' '}
                        ·{' '}
                        <span style={{ color: blocked ? C.blue : C.faint }}>
                          {plural(cnt.active, 'ASSIGNED STEP')}
                        </span>{' '}
                        · {cnt.open} OPEN
                      </>
                    )}
                  </span>
                  <span style={{ flex: 1 }} />
                  {d && o && (
                    <>
                      <Btn
                        small
                        variant="ghost"
                        color={C.sec}
                        disabled={gi === 0}
                        onClick={() => move('department', depts, gi, -1)}
                        title="Move up"
                      >
                        ↑
                      </Btn>
                      <Btn
                        small
                        variant="ghost"
                        color={C.sec}
                        disabled={gi >= depts.length - 1}
                        onClick={() => move('department', depts, gi, 1)}
                        title="Move down"
                      >
                        ↓
                      </Btn>
                      <Btn
                        small
                        variant="ghost"
                        color={C.blue}
                        onClick={() =>
                          setFnForm({ id: null, name: '', department_id: d.id, module_code: '', is_active: true })
                        }
                      >
                        + FUNCTION
                      </Btn>
                      {locked ? (
                        <span title={LOCK_TIP} style={{ ...meta, color: C.faint }}>
                          🔒 Cannot be renamed, switched off or deleted
                        </span>
                      ) : (
                        <>
                          <Btn
                            small
                            variant="ghost"
                            color={C.sec}
                            onClick={() => setDeptForm({ id: d.id, name: d.name })}
                          >
                            RENAME
                          </Btn>
                          <Btn
                            small
                            variant="ghost"
                            color={d.is_active ? C.amber : C.green}
                            onClick={() => toggleDept(d)}
                          >
                            {d.is_active ? 'SWITCH OFF' : 'SWITCH ON'}
                          </Btn>
                          <Btn
                            small
                            variant="ghost"
                            color={C.red}
                            disabled={blocked && !isSuperAdmin}
                            title={blocked ? `Blocked: ${cnt.active} active assignment(s)` : 'Delete'}
                            onClick={() => setConfirmDept(d)}
                          >
                            DELETE
                          </Btn>
                        </>
                      )}
                    </>
                  )}
                </div>

                {o && (
                  <div style={{ padding: '4px 14px 14px 38px' }}>
                    {g.items.length === 0 && noFn.length === 0 && (
                      <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, paddingTop: 8 }}>
                        No functions or members yet.
                      </div>
                    )}
                    {g.items.map((f, fi) => (
                      <FunctionBlock key={f.id} g={g} f={f} fi={fi} />
                    ))}

                    {noFn.length > 0 && (
                      <div
                        style={{ border: `1px dashed ${C.border}`, borderRadius: 6, padding: '8px 10px', marginTop: 8 }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Toggle open={isOpen(nfKey)} onClick={() => flip(nfKey)} label="No function" />
                          <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.sec }}>
                            {d ? 'In this department, no function here' : 'No department, no function'}
                          </span>
                          <span style={meta}>{plural(noFn.length, 'PERSON')}</span>
                        </div>
                        {isOpen(nfKey) && (
                          <div style={{ margin: '6px 0 0 22px' }}>
                            {noFn.map(p => (
                              <PersonRow
                                key={p.id}
                                p={p}
                                k={`${nfKey}/${p.id}`}
                                onDetach={d ? () => pa.removeDepartment(p.id, d.id) : undefined}
                                detachTip={d ? `Take ${p.full_name} out of ${d.name}` : undefined}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {d && (assigned[d.id] || []).length > 0 && (
                      <div style={{ marginTop: 12 }}>
                        <div style={meta}>ASSIGNED STEPS</div>
                        {assigned[d.id].map(s => (
                          <div key={s.id} style={{ fontFamily: exo, fontSize: 13, color: C.sec, padding: '2px 0' }}>
                            {s.step_name}{' '}
                            <span style={{ color: C.faint }}>
                              · {s.process_name}
                              {s.client && s.client !== companyName ? ` · ${s.client}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Panel>
            )
          })}
        </div>
      )}

      {pa.invites.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <Panel title={`AWAITING LOGIN · ${pa.invites.length}`}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>NAME</Th>
                  <Th>NATIONAL ID</Th>
                  <Th>ROLE</Th>
                  <Th>REQUESTED USERNAME</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {pa.invites.map(i => (
                  <tr key={i.id}>
                    <Td style={{ color: C.text, fontWeight: 600 }}>{i.full_name}</Td>
                    <Td style={{ fontFamily: mono, fontSize: 13 }}>
                      {i.national_id || i.passport_number
                        ? `${i.nationality || ''} ${i.national_id || i.passport_number}${i.passport_number && !i.national_id ? ' (passport)' : ''}`
                        : '—'}
                    </Td>
                    <Td>{pa.roleBadge(i.portal_role)}</Td>
                    <Td style={{ fontFamily: mono, fontSize: 13 }}>{i.username || '—'}</Td>
                    <Td style={{ textAlign: 'right' }}>{pa.inviteActions(i)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}

      {showRemoved && removed.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <Panel title={`REMOVED · ${removed.length}`}>
            <div style={{ padding: '4px 14px 10px' }}>
              {removed.map(p => (
                <PersonRow key={p.id} p={p} k={`removed/${p.id}`} />
              ))}
            </div>
          </Panel>
        </div>
      )}

      {pa.drawers}

      <Drawer
        open={!!deptForm}
        onClose={() => setDeptForm(null)}
        kicker={companyName.toUpperCase()}
        title={deptForm?.id ? 'RENAME DEPARTMENT' : 'NEW DEPARTMENT'}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setDeptForm(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy || !deptForm?.name.trim()} onClick={saveDept}>
              SAVE
            </Btn>
          </>
        }
      >
        <Field label="NAME" required>
          <Input
            autoFocus
            value={deptForm?.name || ''}
            maxLength={80}
            onChange={e => deptForm && setDeptForm({ ...deptForm, name: e.target.value })}
            onKeyDown={e => {
              if (e.key === 'Enter') saveDept()
            }}
          />
        </Field>
      </Drawer>

      <Drawer
        open={!!fnForm}
        onClose={() => setFnForm(null)}
        kicker={companyName.toUpperCase()}
        title={fnForm?.id ? 'EDIT FUNCTION' : 'NEW FUNCTION'}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setFnForm(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy || !fnForm?.name.trim()} onClick={saveFn}>
              SAVE
            </Btn>
          </>
        }
      >
        {fnForm && (
          <>
            <Field label="NAME" required>
              <Input
                autoFocus
                value={fnForm.name}
                maxLength={80}
                placeholder="e.g. Foreign Outbound"
                onChange={e => setFnForm({ ...fnForm, name: e.target.value })}
              />
            </Field>
            <Field label="CODE">
              <Input
                value={fnForm.module_code}
                maxLength={16}
                placeholder="e.g. FOU"
                onChange={e => setFnForm({ ...fnForm, module_code: e.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="DEPARTMENT">
              <Select
                value={fnForm.department_id}
                onChange={v => setFnForm({ ...fnForm, department_id: v || NO_DEPT })}
                options={deptOptions}
              />
            </Field>
            <label
              style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: exo, fontSize: 14, color: C.sec }}
            >
              <input
                type="checkbox"
                checked={fnForm.is_active}
                onChange={e => setFnForm({ ...fnForm, is_active: e.target.checked })}
              />{' '}
              Active
            </label>
          </>
        )}
      </Drawer>

      <Drawer
        open={!!confirm}
        onClose={() => setConfirm(null)}
        kicker="DELETE FUNCTION"
        title={confirm ? `Delete ${confirm.name}?` : ''}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setConfirm(null)}>
              KEEP
            </Btn>
            <Btn color={C.red} disabled={busy} onClick={deleteFn}>
              DELETE
            </Btn>
          </>
        }
      >
        <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, lineHeight: 1.5 }}>
          {confirm?.detail} This cannot be undone.
        </div>
      </Drawer>

      <Drawer
        open={!!confirmDept}
        onClose={() => setConfirmDept(null)}
        kicker="DELETE DEPARTMENT"
        title={confirmDept?.name.toUpperCase() || ''}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setConfirmDept(null)}>
              KEEP
            </Btn>
            {confirmDept &&
              (delCounts.active > 0 ? (
                isSuperAdmin && (
                  <Btn color={C.red} disabled={busy} onClick={() => removeDept(confirmDept, true)}>
                    OVERRIDE AND DELETE
                  </Btn>
                )
              ) : (
                <Btn color={C.red} disabled={busy} onClick={() => removeDept(confirmDept, false)}>
                  DELETE
                </Btn>
              ))}
          </>
        }
      >
        {confirmDept &&
          (delCounts.active > 0 ? (
            <>
              <div style={{ fontFamily: exo, fontSize: 14, color: C.amber, lineHeight: 1.6 }}>
                This department has {delCounts.active} active step assignment(s) and {delCounts.open} open step(s).
                Deleting it is blocked until they are cleared.
                {isSuperAdmin &&
                  ' The Portal Super Admin can override: the assignments below are removed and members are taken out of this department (they keep their other departments).'}
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <Th>STEP</Th>
                    <Th>PROCESS</Th>
                    <Th>CLIENT</Th>
                  </tr>
                </thead>
                <tbody>
                  {(assigned[confirmDept.id] || []).map(s => (
                    <tr key={s.id}>
                      <Td>{s.step_name}</Td>
                      <Td>{s.process_name}</Td>
                      <Td>{s.client}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, lineHeight: 1.5 }}>
              {(() => {
                const n = fns.filter(f => f.department_id === confirmDept.id).length
                return n ? `Its ${n} function(s) stay, under "Not in a department". ` : ''
              })()}
              Members are taken out of this department and keep their other departments. This cannot be undone.
            </div>
          ))}
      </Drawer>
    </div>
  )
}
