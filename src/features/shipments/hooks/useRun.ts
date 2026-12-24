'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RpcName } from '@/infra/supabase/database.types'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'
import { getRun, listEvents, listFlow, listNodes, runFlowAction, stepNames, userNames } from '../data/flow'
import type { Run, RunBox, RunEvent, RunNode, RunView } from '../lib/run'

const present = (ids: (string | null)[]) => Array.from(new Set(ids.filter((x): x is string => !!x)))

/** The names of the steps and of the people who did something. */
async function readNames(db: Db, nodes: RunNode[], events: RunEvent[]): Promise<Pick<RunView, 'names' | 'people'>> {
  const steps = present(nodes.map(x => x.step_id))
  const actors = present(events.map(e => e.actor))
  const [st, us] = await Promise.all([
    steps.length ? stepNames(db, steps) : null,
    actors.length ? userNames(db, actors) : null,
  ])
  return {
    names: Object.fromEntries((st?.data || []).map(s => [s.id, s.name])),
    people: Object.fromEntries((us?.data || []).map(u => [u.id, u.full_name])),
  }
}

/** Reads the whole card. A missing answer is an error, so that it never looks as if nothing had run. */
async function readRun(db: Db, shipmentId: string): Promise<{ error?: string; view?: RunView | null }> {
  const { data: r, error } = await getRun(db, shipmentId)
  if (error) return { error: errMsg(error) }
  if (!r?.flow_status) return { view: null }
  const [n, f, ev] = await Promise.all([
    listNodes(db, r.template_id as string, r.flow_version as number),
    listFlow(db, shipmentId),
    listEvents(db, shipmentId),
  ])
  const missing = n.error || f.error || ev.error
  if (missing) return { error: errMsg(missing) }
  const nodes = (n.data || []) as RunNode[]
  const events = (ev.data || []) as RunEvent[]
  const names = await readNames(db, nodes, events)
  return { view: { run: r as Run, nodes, events, flow: (f.data || []) as RunBox[], ...names } }
}

export type Act = (fn: RpcName, args: Record<string, unknown>, ok: string, confirm?: string) => Promise<void>

/** The workflow run of a shipment: undefined while it is read, null when the shipment has none. */
export function useRun(shipmentId: string, flash: (m: string, ok?: boolean) => void) {
  const supabase = useMemo(() => createClient(), [])
  const [view, setView] = useState<RunView | null | undefined>(undefined)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  const round = useRef(0)

  const load = useCallback(async () => {
    const mine = ++round.current
    const answer = await readRun(supabase, shipmentId)
    if (mine !== round.current) return
    setFailed(answer.error || '')
    if (answer.view !== undefined) setView(answer.view)
  }, [shipmentId, supabase])
  useEffect(() => {
    load()
  }, [load])

  // keep it fresh while something is running (timers, outside tools)
  const running = view?.run.flow_status === 'RUNNING'
  useEffect(() => {
    if (!running) return
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [running, load])

  const act: Act = async (fn, args, ok, confirm) => {
    if (confirm && !window.confirm(confirm)) return
    setBusy(true)
    const { error } = await runFlowAction(supabase, fn, { p_ship: shipmentId, ...args })
    setBusy(false)
    if (error) flash(errMsg(error), false)
    else {
      flash(ok)
      load()
    }
  }
  return { view, failed, busy, load, act }
}
