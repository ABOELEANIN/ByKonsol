import { useCallback, useEffect, useRef, useState } from 'react'
import { companyRows } from '@/infra/session/companies'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { needed, rowsOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import {
  activeTemplates,
  departmentMembersWithFunctions,
  departmentsOf,
  functionsOf,
  stepAssignmentsOf,
  templatePhasesWithSteps,
} from '../data/assignmentReads'
import { assignStep, myPartnerCompaniesJ, unassignStep } from '../data/assignments'
import { offeredFunctions, type Assign, type Dept, type Fn } from '../lib/assignmentRules'

interface Tpl {
  id: string
  name: string
  tenant_id: string
  modules: { code: string } | null
}
export interface Step {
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
export interface Routing {
  /** The process that these steps belong to */
  template: string
  phases: Phase[]
  depts: Dept[]
  fns: Fn[]
  /** Also functions that nobody holds now: an assignment can still use them */
  functionNames: Record<string, string>
  companyNames: Record<string, string>
  linked: string[]
  assigns: Assign[]
}

const namesOf = (rows: { id: string; name: string }[]) => Object.fromEntries(rows.map(r => [r.id, r.name]))

/** Everything the screen shows of one process. A list that cannot be read stops it: an empty one would say UNASSIGNED. */
async function readRouting(db: Db, tpl: Tpl): Promise<Routing> {
  const owner = tpl.tenant_id
  const [ph, partners, companies] = await Promise.all([
    templatePhasesWithSteps(db, tpl.id),
    myPartnerCompaniesJ(db, { p_company: owner, p_with_users: true }),
    companyRows(db).select('id,name').neq('account_type', 'none'),
  ])
  const phases = rowsOf<Phase>(needed(ph)).map(p => ({
    ...p,
    steps: [...(p.steps || [])].sort((a, b) => a.position - b.position),
  }))
  const linked = rowsOf<{ organization_id: string }>(needed(partners)).map(r => r.organization_id)
  const stepIds = phases.flatMap(p => p.steps.map(s => s.id))
  const [departments, functions, assigned] = await Promise.all([
    departmentsOf(db, [owner, ...linked]),
    functionsOf(db, [owner, ...linked]),
    stepIds.length ? stepAssignmentsOf(db, stepIds) : { data: [], error: null },
  ])
  const depts = rowsOf<Dept>(needed(departments))
  const functionNames = namesOf(rowsOf(needed(functions)))
  const members = depts.length
    ? needed(
        await departmentMembersWithFunctions(
          db,
          depts.map(d => d.id),
        ),
      )
    : []
  return {
    template: tpl.id,
    phases,
    depts,
    fns: offeredFunctions(functionNames, rowsOf(members)),
    functionNames,
    companyNames: namesOf(rowsOf(needed(companies))),
    linked,
    assigns: rowsOf<Assign>(needed(assigned)),
  }
}

export function useAssignments(myCompanyId: string, flash: (text: string, ok?: boolean) => void) {
  const [supabase] = useState(() => createClient())
  const [tpls, setTpls] = useState<Tpl[]>([])
  const [tplId, setTplId] = useState('')
  const [routing, setRouting] = useState<Routing | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const ask = useLatest()
  const tell = useRef(flash)
  useEffect(() => {
    tell.current = flash
  })

  const loadList = useCallback(async () => {
    const answer = await activeTemplates(supabase)
    setErr(unread(answer))
    if (answer.error) return
    const list = rowsOf<Tpl>(answer.data)
    setTpls(list)
    if (list.length) setTplId(cur => cur || (list.find(t => t.tenant_id === myCompanyId) || list[0]).id)
  }, [supabase, myCompanyId])
  useEffect(() => {
    void loadList()
  }, [loadList])

  const tpl = tpls.find(t => t.id === tplId)
  const load = useCallback(async () => {
    if (!tpl) return
    const newest = ask()
    try {
      const next = await readRouting(supabase, tpl)
      if (!newest()) return
      setErr('')
      setRouting(next)
    } catch (e) {
      if (newest()) setErr(errMsg(e))
    }
  }, [ask, supabase, tpl])
  useEffect(() => {
    load()
  }, [load])

  async function save(work: PromiseLike<{ error: unknown }>, done: string) {
    setBusy(true)
    const { error } = await work
    setBusy(false)
    if (error) {
      tell.current(errMsg(error), false)
      return
    }
    tell.current(done)
    load()
  }
  const assign = (p_step: string, pick: string) => {
    const [p_department, fn] = pick.split('|')
    if (p_department) save(assignStep(supabase, { p_step, p_department, p_function: fn || null }), 'Step assigned')
  }
  const unassign = (a: Assign) => save(unassignStep(supabase, { p_assignment: a.id }), 'Assignment cleared')

  // the steps of the process chosen before are never shown under the name of this one
  return {
    ...{ tpls, tplId, setTplId, tpl, err, busy, load, loadList, assign, unassign },
    routing: routing?.template === tplId ? routing : null,
    companyNames: routing?.companyNames || {},
  }
}
