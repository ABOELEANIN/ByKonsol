import { useEffect, useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { unread } from '@/shared/lib/answers'
import { runEdges, runFlow, runShipment, versionEdges, versionNodes } from '../data/reads'
import { matchDraft, matchVersion, runOnDraft, type RunMap } from '../lib/flowCompare'
import type { FlowRow, RunRow } from './FlowDebug'
import type { WEdge, WNode } from './flowShared'

const EMPTY: RunMap = { flow: {}, fired: {}, runNode: {} }

/** The run as it is now: its state, and how many of its boxes are finished. */
function runNow(r: RunRow, shipment: { flow_status: string | null; reference: string } | null, map: RunMap): RunRow {
  const rows = Object.values(map.flow)
  return {
    ...r,
    flow_status: shipment?.flow_status || r.flow_status,
    reference: shipment?.reference || r.reference,
    done: rows.filter(x => x.status === 'DONE' || x.status === 'SKIPPED').length,
    total: rows.length,
  }
}

/** Shows a run on the canvas, and follows it every 2.5 seconds while it is running. */
export function useFlowReplay(p: {
  supabase: Db
  templateId: string
  nodes: WNode[]
  edges: WEdge[]
  flash: (msg: string, ok?: boolean) => void
}) {
  const { supabase, templateId, nodes, edges, flash } = p
  const [replay, setReplay] = useState<RunRow | null>(null)
  const [rmap, setRmap] = useState(EMPTY)
  const wanted = useRef<string | null>(null) // the run that is open: an answer about another one is not shown

  /** Gives the reason when the run could not be read: what is on the canvas then stays, a run is never shown as empty. */
  async function refresh(r: RunRow): Promise<string> {
    const [sh, fl, re] = await Promise.all([
      runShipment(supabase, r.id),
      runFlow(supabase, r.id),
      runEdges(supabase, r.id),
    ])
    let why = unread(sh, fl, re)
    const draft = { nodes, edges }
    let match = matchDraft(draft)
    if (r.flow_version) {
      const [vn, ve] = await Promise.all([
        versionNodes(supabase, templateId, r.flow_version),
        versionEdges(supabase, templateId, r.flow_version),
      ])
      why ||= unread(vn, ve)
      match = matchVersion(draft, { nodes: vn.data || [], edges: ve.data || [] })
    }
    if (why || wanted.current !== r.id) return why
    const map = runOnDraft((fl.data || []) as FlowRow[], re.data || [], match)
    setRmap(map)
    setReplay(runNow(r, sh.data, map))
    return ''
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
    async loadReplay(r: RunRow) {
      wanted.current = r.id
      const why = await refresh(r)
      if (why && wanted.current === r.id) flash(why, false)
    },
    exitReplay() {
      wanted.current = null
      setReplay(null)
    },
  }
}
