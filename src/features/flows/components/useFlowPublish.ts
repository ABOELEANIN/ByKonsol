import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { useRouter } from '@/shared/lib/nav'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'
import { flowDiscard, flowPublish, flowStartManual, flowStats, flowValidate } from '../data/flow'
import { slowestBox, speedOf, type Speed } from '../lib/flowGraph'
import type { Issue, WNode } from './flowShared'
import type { useFlowUndo } from './useFlowUndo'

/** The buttons above the canvas: check, publish, back to the published version, start a run, and the speed of the boxes. */
export function useFlowPublish(p: {
  supabase: Db
  templateId: string
  nodes: WNode[]
  setIssues: Dispatch<SetStateAction<Issue[]>>
  flash: (msg: string, ok?: boolean) => void
  run: ReturnType<typeof useFlowUndo>['run']
}) {
  const { supabase, templateId, nodes, flash, run } = p
  const router = useRouter()
  const [showIssues, setShowIssues] = useState(false)
  const [speed, setSpeed] = useState<Speed | null>(null)
  const slowest = useMemo(() => slowestBox(nodes, speed), [nodes, speed])

  async function toggleSpeed() {
    if (speed) return setSpeed(null)
    const { data, error } = await flowStats(supabase, { p_template: templateId })
    if (error) return flash(errMsg(error), false)
    const rows = (data || []) as Parameters<typeof speedOf>[0]
    setSpeed(speedOf(rows))
    if (!rows.length) flash('No runs yet: speed shows once shipments have gone through this workflow')
  }
  async function check() {
    const { data, error } = await flowValidate(supabase, { p_template: templateId })
    if (error) {
      flash(errMsg(error), false)
      return null
    }
    const list = (data || []) as Issue[]
    p.setIssues(list)
    setShowIssues(true)
    if (!list.length) flash('No mistakes found')
    return list
  }
  async function publish() {
    const list = await check()
    if (!list) return
    if (list.some(i => i.severity === 'ERROR')) return flash('Fix the mistakes marked in red first', false)
    const v = await run<number>(() => flowPublish(supabase, { p_template: templateId }), undefined, false)
    if (v) flash(`Published as version ${v}. New runs use it from now on.`)
  }
  async function discard() {
    if (!window.confirm('Throw away the changes since the last publish? (You can undo this with Ctrl+Z.)')) return
    await run(() => flowDiscard(supabase, { p_template: templateId }), 'Back to the published version')
  }
  async function startRun() {
    const mode = window.prompt(
      'Mode of transport: APAX, ACAO, FEXP, OFCL, OLCL, OCNS, IFTL, ILTL or IGRP abroad, DOMT or DEXP at home:',
      '',
    )
    if (mode === null) return
    const order = window.prompt('Number of the approved order that the shipment starts from:', '')
    if (order === null) return
    const { data, error } = await flowStartManual(supabase, {
      ...{ p_template: templateId, p_order: order || null, p_mode: mode || null },
    })
    if (error) return flash(errMsg(error), false)
    router.push(`/shipments/${data}`)
  }
  return { showIssues, setShowIssues, speed, slowest, toggleSpeed, check, publish, discard, startRun }
}
