'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Badge, Btn, C, Empty, PageHeader, Panel, Select, errMsg, exo, mono, useToast } from '@/components/ui/kit'
import { companyRows } from '@/lib/companies'

interface Tpl {
  id: string
  name: string
  tenant_id: string
  modules: { code: string } | null
}
interface Step {
  id: string
  name: string
  position: number
  is_external: boolean
}
interface Phase {
  id: string
  name: string
  position: number
  steps: Step[]
}
interface Dept {
  id: string
  name: string
  company_id: string
}
interface Assign {
  id: string
  step_id: string
  department_id: string
  function_id: string | null
}
interface Fn {
  id: string
  name: string
  department_id: string
}

const MOD: Record<string, string> = { FOU: '#38BDF8', FIN: '#A855F7', LOU: '#22C55E', LIN: '#F97316' }

export default function AssignmentsClient({
  myCompanyId,
  isPlatformAdmin,
}: {
  myCompanyId: string
  isPlatformAdmin: boolean
}) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [tpls, setTpls] = useState<Tpl[]>([])
  const [tplId, setTplId] = useState('')
  const [phases, setPhases] = useState<Phase[]>([])
  const [depts, setDepts] = useState<Dept[]>([])
  const [companyNames, setCompanyNames] = useState<Record<string, string>>({})
  const [linked, setLinked] = useState<string[]>([])
  const [assigns, setAssigns] = useState<Assign[]>([])
  const [fns, setFns] = useState<Fn[]>([])
  const [allFnNames, setAllFnNames] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    supabase
      .from('templates')
      .select('id,name,tenant_id,modules(code)')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => {
        const list = (data || []) as any as Tpl[]
        setTpls(list)
        if (list.length) setTplId(cur => cur || (list.find(t => t.tenant_id === myCompanyId) || list[0]).id)
      })
  }, [supabase, myCompanyId])

  const tpl = tpls.find(t => t.id === tplId)

  const load = useCallback(async () => {
    if (!tpl) return
    setLoading(true)
    const owner = tpl.tenant_id
    const [ph, ts, tn] = await Promise.all([
      supabase
        .from('phases')
        .select('id,name,position,steps(id,name,position,is_external)')
        .eq('template_id', tpl.id)
        .order('position'),
      supabase.rpc('fn_my_partner_companies_j', { p_company: owner, p_with_users: true }),
      companyRows(supabase).select('id,name').neq('account_type', 'none'),
    ])
    const linkedIds = ((ts.data || []) as any[]).map((r: any) => r.company_id as string)
    const { data: d } = await supabase
      .from('departments')
      .select('id,name,company_id')
      .in('company_id', [owner, ...linkedIds])
      .order('name')
    // Functions offered per department = the functions its people hold (from the company's Functions list)
    const dIds = ((d || []) as any[]).map(x => x.id)
    const [{ data: fl }, { data: ud }] = await Promise.all([
      supabase
        .from('functions')
        .select('id,name,company_id')
        .in('company_id', [owner, ...linkedIds])
        .order('name'),
      dIds.length
        ? supabase
            .from('user_departments')
            .select('department_id,users(function_ids,removed_at)')
            .in('department_id', dIds)
        : Promise.resolve({ data: [] as any[] }),
    ])
    const pairs: Fn[] = []
    for (const r of (ud || []) as any[]) {
      const u = Array.isArray(r.users) ? r.users[0] : r.users
      if (!u || u.removed_at) continue
      for (const fid of (u.function_ids || []) as string[]) {
        const fx = ((fl || []) as any[]).find(x => x.id === fid)
        if (fx && !pairs.some(p => p.id === fid && p.department_id === r.department_id))
          pairs.push({ id: fid, name: fx.name, department_id: r.department_id })
      }
    }
    // Keep functions already used by an assignment visible even if nobody holds them now
    const allFns = (fl || []) as any[]
    setFns(pairs.sort((a, b) => a.name.localeCompare(b.name)))
    setAllFnNames(Object.fromEntries(allFns.map(x => [x.id, x.name])))
    const stepIds = ((ph.data || []) as any[]).flatMap(p => (p.steps || []).map((s: any) => s.id))
    const { data: sa } = stepIds.length
      ? await supabase
          .from('step_assignments')
          .select('id,step_id,department_id,function_id')
          .in('step_id', stepIds)
          .not('department_id', 'is', null)
      : { data: [] as any[] }
    setPhases(
      ((ph.data || []) as any[]).map(p => ({
        ...p,
        steps: [...(p.steps || [])].sort((a: Step, b: Step) => a.position - b.position),
      })),
    )
    setLinked(linkedIds)
    setDepts((d || []) as Dept[])
    setAssigns((sa || []) as Assign[])
    const names: Record<string, string> = {}
    ;((tn.data || []) as any[]).forEach(t => {
      names[t.id] = t.name
    })
    setCompanyNames(names)
    setLoading(false)
  }, [supabase, tpl])
  useEffect(() => {
    load()
  }, [load])

  const options = useMemo(() => {
    if (!tpl) return []
    // A step goes to a whole department, or to one function inside it ("Logistics › Foreign Inbound")
    return depts
      .flatMap(d => {
        const group =
          d.company_id === tpl.tenant_id
            ? `INTERNAL — ${companyNames[d.company_id] || ''}`
            : `EXTERNAL — ${companyNames[d.company_id] || 'Partner'}`
        const own = fns.filter(f => f.department_id === d.id)
        return [
          { value: d.id, label: own.length ? `${d.name} — whole department` : d.name, group },
          ...own.map(f => ({ value: `${d.id}|${f.id}`, label: `${d.name} › ${f.name}`, group })),
        ]
      })
      .sort(
        (a, b) =>
          (a.group.startsWith('INTERNAL') ? -1 : 1) - (b.group.startsWith('INTERNAL') ? -1 : 1) ||
          a.group.localeCompare(b.group),
      )
  }, [depts, fns, companyNames, tpl])

  async function assign(stepId: string, pick: string) {
    if (!pick) return
    const [deptId, fnId] = pick.split('|')
    const { error } = await supabase.rpc('fn_assign_step', {
      p_step: stepId,
      p_department: deptId,
      p_function: fnId || null,
    })
    if (error) flash(errMsg(error), false)
    else {
      flash('Step assigned')
      load()
    }
  }
  async function unassign(a: Assign) {
    const { error } = await supabase.rpc('fn_unassign_step', { p_assignment: a.id })
    if (error) flash(errMsg(error), false)
    else {
      flash('Assignment cleared')
      load()
    }
  }

  const totalSteps = phases.reduce((n, p) => n + p.steps.length, 0)
  const routed = new Set(assigns.map(a => a.step_id)).size

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="ROUTING"
        title="STEP ASSIGNMENT"
        sub="ASSIGN EACH STEP TO A DEPARTMENT, OR TO ONE FUNCTION IN IT — INTERNAL OR A LINKED PARTNER"
        right={
          <Select
            value={tplId}
            onChange={setTplId}
            style={{ width: 340 }}
            options={tpls.map(t => ({
              value: t.id,
              label: `${t.modules?.code ? t.modules.code + ' · ' : ''}${t.name}`,
              group: isPlatformAdmin ? companyNames[t.tenant_id] || 'Company' : undefined,
            }))}
          />
        }
      />

      {!tpl ? (
        <Panel>
          <Empty>NO PROCESSES YET — CREATE ONE UNDER PROCESSES</Empty>
        </Panel>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
            <Badge color={MOD[tpl.modules?.code || ''] || C.blue}>{tpl.modules?.code || 'PROCESS'}</Badge>
            <span style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em' }}>
              {routed} OF {totalSteps} STEPS ROUTED · {linked.length} LINKED PARTNER{linked.length !== 1 ? 'S' : ''}
            </span>
          </div>
          {loading ? (
            <Panel>
              <Empty>LOADING…</Empty>
            </Panel>
          ) : (
            phases.map(p => (
              <Panel
                key={p.id}
                id={p.id}
                title={`PHASE ${p.position} · ${p.name.toUpperCase()}`}
                style={{ marginBottom: 12 }}
              >
                {p.steps.length === 0 ? (
                  <Empty>NO STEPS</Empty>
                ) : (
                  p.steps.map(s => {
                    const mine = assigns.filter(a => a.step_id === s.id)
                    return (
                      <div
                        key={s.id}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1.2fr 260px',
                          gap: 12,
                          alignItems: 'center',
                          padding: '10px 16px',
                          borderBottom: `1px solid ${C.border}`,
                        }}
                      >
                        <div>
                          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginRight: 8 }}>
                            {p.position}.{s.position}
                          </span>
                          <span style={{ fontFamily: exo, fontSize: 14, color: C.text }}>{s.name}</span>
                          {s.is_external && (
                            <span style={{ marginLeft: 8 }}>
                              <Badge color={C.orange}>EXTERNAL</Badge>
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {mine.length === 0 ? (
                            <span style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>UNASSIGNED</span>
                          ) : (
                            mine.map(a => {
                              const d = depts.find(x => x.id === a.department_id)
                              const internal = d?.company_id === tpl.tenant_id
                              return (
                                <span
                                  key={a.id}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    fontFamily: exo,
                                    fontSize: 13,
                                    color: internal ? C.green : C.orange,
                                    border: `1px solid ${internal ? C.green : C.orange}44`,
                                    borderRadius: 4,
                                    padding: '2px 4px 2px 8px',
                                  }}
                                >
                                  {d
                                    ? `${internal ? '' : (companyNames[d.company_id] || '') + ' · '}${d.name}${a.function_id ? ' › ' + (allFnNames[a.function_id] || '') : ''}`
                                    : 'Department'}
                                  <button
                                    onClick={() => unassign(a)}
                                    title="Clear assignment"
                                    style={{
                                      background: 'none',
                                      border: 'none',
                                      color: C.muted,
                                      cursor: 'pointer',
                                      fontSize: 13,
                                    }}
                                  >
                                    ×
                                  </button>
                                </span>
                              )
                            })
                          )}
                        </div>
                        <Select
                          value=""
                          onChange={v => assign(s.id, v)}
                          placeholder="+ assign to department or function…"
                          options={options.filter(
                            o =>
                              !mine.some(
                                a =>
                                  (a.function_id ? `${a.department_id}|${a.function_id}` : a.department_id) === o.value,
                              ),
                          )}
                          style={{ padding: '6px 8px', fontSize: 13 }}
                        />
                      </div>
                    )
                  })
                )}
              </Panel>
            ))
          )}
          {options.length === 0 && !loading && (
            <div style={{ fontFamily: mono, fontSize: 12, color: C.amber, marginTop: 8 }}>
              NO DEPARTMENTS AVAILABLE — CREATE INTERNAL DEPARTMENTS OR LINK A PARTNER FIRST.
            </div>
          )}
          <div style={{ marginTop: 10 }}>
            <Btn small variant="ghost" color={C.sec} onClick={load}>
              REFRESH
            </Btn>
          </div>
        </>
      )}
      {node}
    </div>
  )
}
