import { useEffect, useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { runEdges, runFlow, runShipment, versionEdges, versionNodes } from '../data/reads'
import { matchDraft, matchVersion, runOnDraft, type RunMap } from '../lib/flowCompare'
import type { FlowRow, RunRow } from './FlowDebug'
import type { WEdge, WNode } from './flowShared'

const EMPTY: RunMap = { flow: {}, fired: {}, runNode: {} }

/** Shows a run on the canvas, and follows it every 2.5 seconds while it is running. */
export function useFlowReplay(p: { supabase: Db; templateId: string; nodes: WNode[]; edges: WEdge[] }) {
  const { supabase, templateId, nodes, edges } = p
  const [replay, setReplay] = useState<RunRow | null>(null)
  const [rmap, setRmap] = useState(EMPTY)
  const wanted = useRef<string | null>(null) // the run that is open: an answer about another one is not shown

  async function refresh(r: RunRow) {
    const [sh, fl, re] = await Promise.all([
      runShipment(supabase, r.id),
      runFlow(supabase, r.id),
      runEdges(supabase, r.id),
    ])
    const draft = { nodes, edges }
    let match = matchDraft(draft)
    if (r.flow_version) {
      const [vn, ve] = await Promise.all([
        versionNodes(supabase, templateId, r.flow_version),
        versionEdges(supabase, templateId, r.flow_version),
      ])
      match = matchVersion(draft, { nodes: vn.data || [], edges: ve.data || [] })
    }
    if (wanted.current !== r.id) return
    const map = runOnDraft((fl.data || []) as FlowRow[], re.data || [], match)
    const rows = Object.values(map.flow)
    setRmap(map)
    setReplay({
      ...r,
      flow_status: sh.data?.flow_status || r.flow_status,
      reference: sh.data?.reference || r.reference,
      done: rows.filter(x => x.status === 'DONE' || x.status === 'SKIPPED').length,
      total: rows.length,
    })
  }
  useEffect(() => {
    if (!replay || replay.flow_status !== 'RUNNING') return
    let asking = false // on a slow line the next question waits for the answer
    const iv = setInterval(async () => {
      if (asking) return
      asking = true
      await refresh(replay)
      asking = false
    }, 2500)
    return () => clearInterval(iv)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- poll keyed on the run, not on each replay update
  }, [replay?.id, replay?.flow_status, nodes, edges])

  return {
    ...{ replay, rmap, refreshReplay: refresh },
    loadReplay(r: RunRow) {
      wanted.current = r.id
      return refresh(r)
    },
    exitReplay() {
      wanted.current = null
      setReplay(null)
    },
  }
}
