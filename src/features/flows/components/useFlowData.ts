import { useCallback, useEffect, useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { rowsOf, unread } from '@/shared/lib/answers'
import {
  assignedSteps,
  builderPhases,
  departments,
  draftEdges,
  draftNodes,
  formFields,
  jobFunctions,
  knowledgeTitles,
  listAnnotations,
  otherTemplates,
  templateState,
} from '../data/reads'
import { flowAiStatus, flowValidate } from '../data/flow'
import type { Ann, FField, Issue, Phase, Step, WEdge, WNode } from './flowShared'

type Named = { id: string; name: string }
type Template = {
  tenant_id: string
  flow_version: number
  flow_dirty: boolean
  flow_published_at: string | null
  name: string
}
const none = Promise.resolve({ data: [], error: null })
/** What is on the screen stays when there is no answer */
const put = <T>(set: (rows: T[]) => void, { data, error }: { data: unknown; error: unknown }) => {
  if (!error) set(rowsOf<T>(data))
}

/** Everything the workflow editor reads: the draft, its steps with their forms, and the lists of the organization. */
export function useFlowData(supabase: Db, templateId: string) {
  const [loading, setLoading] = useState(true)
  const [nodes, setNodes] = useState<WNode[]>([])
  const [edges, setEdges] = useState<WEdge[]>([])
  const [notes, setNotes] = useState<Ann[]>([])
  const [steps, setSteps] = useState<Step[]>([])
  const [phases, setPhases] = useState<Phase[]>([])
  const [fields, setFields] = useState<FField[]>([])
  const [depts, setDepts] = useState<Named[]>([])
  const [fns, setFns] = useState<Named[]>([])
  const [assigned, setAssigned] = useState<Set<string>>(new Set())
  const [tpl, setTpl] = useState<Template | null>(null)
  const [issues, setIssues] = useState<Issue[]>([])
  const [ai, setAi] = useState<{ connected: boolean; model: string; can_set: boolean } | null>(null)
  const [tplList, setTplList] = useState<Named[]>([])
  const [kb, setKb] = useState<{ id: string; title: string }[]>([])

  const [why, setWhy] = useState('')

  const round = useRef(0)
  const load = useCallback(async () => {
    const mine = ++round.current // only the newest reading is shown
    const [n, e, ph, t, an] = await Promise.all([
      draftNodes(supabase, templateId),
      draftEdges(supabase, templateId),
      builderPhases(supabase, templateId),
      templateState(supabase, templateId),
      listAnnotations(supabase, templateId),
    ])
    if (mine !== round.current) return
    // a draft that could not be read is not an empty one: what was on the canvas stays
    setWhy(unread(n, e, ph, t, an))
    if (unread(n, e, t)) return setLoading(false)
    const phs = rowsOf<Phase & { steps?: Step[] }>(ph.data)
    const st = phs.flatMap(p => p.steps || [])
    const ids = st.map(s => s.id)
    put(setNodes, n)
    put(setEdges, e)
    put(setNotes, an)
    put(setPhases, { data: phs.map(p => ({ id: p.id, name: p.name, position: p.position })), error: ph.error })
    put(setSteps, { data: st, error: ph.error })
    setTpl(t.data)
    const company = t.data?.tenant_id
    // a template of ByKONSOL itself has no departments and people of its own
    const of = <T>(ask: (id: string) => T) => (company ? ask(company) : none)
    const forSteps = <T>(ask: (ids: string[]) => T) => (ids.length ? ask(ids) : none)
    const [ff, dd, fx, sa, iv, tl, kn, as] = await Promise.all([
      forSteps(ids => formFields(supabase, ids)),
      of(id => departments(supabase, id)),
      of(id => jobFunctions(supabase, id)),
      forSteps(ids => assignedSteps(supabase, ids)),
      n.data?.length ? flowValidate(supabase, { p_template: templateId }) : none,
      of(id => otherTemplates(supabase, id, templateId)),
      of(id => knowledgeTitles(supabase, id)),
      flowAiStatus(supabase),
    ])
    if (mine !== round.current) return
    put(setTplList, tl)
    put(setKb, kn)
    setAi(as.data || null)
    // without the phases the steps are not known, so neither is what belongs to them
    const known = <A>(answer: A) => (ph.error ? ph : answer)
    put(setFields, known(ff))
    put(setDepts, dd)
    put(setFns, fx)
    put<{ step_id: string }>(rows => setAssigned(new Set(rows.map(r => r.step_id))), known(sa))
    put(setIssues, iv)
    setLoading(false)
  }, [supabase, templateId])
  useEffect(() => {
    load()
  }, [load])

  return {
    ...{ loading, nodes, setNodes, edges, notes, setNotes, steps, phases, fields, depts, fns, assigned, tpl },
    ...{ issues, setIssues, ai, tplList, kb, load, why },
  }
}
