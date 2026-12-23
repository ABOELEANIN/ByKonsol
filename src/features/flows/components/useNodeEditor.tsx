import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg, useToast } from '@/shared/ui/kit'
import { systemTools } from '../data/reads'
import { updateNode, updateStep } from '../data/tables'
import { savedConfig } from '../lib/nodeConfig'
import {
  STEP_KINDS,
  type FField,
  type NodeConfig,
  type Phase,
  type Step,
  type VarGroup,
  type WNode,
} from './flowShared'

export type NodeDrawerProps = {
  templates?: { id: string; name: string }[]
  knowledge?: { id: string; title: string }[]
  n: WNode
  step?: Step
  phases: Phase[]
  steps: Step[]
  fields: FField[]
  depts: { id: string; name: string }[]
  fns: { id: string; name: string }[]
  incoming: number
  vars: VarGroup[]
  readOnly: boolean
  beforeSave: () => Promise<void>
  onClose: () => void
  onForm: (s: Step) => void
  onSaved: () => void
  onDelete: () => void
}

/** What is typed in the drawer of a box, and how it is saved. */
export function useNodeEditor(props: NodeDrawerProps) {
  const { n, step, beforeSave, onSaved } = props
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [label, setLabel] = useState(n.label || '')
  const [s, setS] = useState({
    name: step?.name || '',
    description: step?.description || '',
    phase_id: step?.phase_id || '',
    sla: step?.sla_hours?.toString() || '',
    optional: !!step?.is_optional,
    external: !!step?.is_external,
    mode: step?.dependency_mode || 'ALL',
    tool: step?.tool_type || '',
  })
  const [toolOpts, setToolOpts] = useState<{ value: string; label: string; group?: string }[]>([])
  useEffect(() => {
    if (!STEP_KINDS.includes(n.kind)) return
    systemTools(supabase).then(({ data }) =>
      setToolOpts(
        (data || []).map(t => ({
          value: t.code,
          label: t.status === 'ACTIVE' ? t.name : `${t.name} (${t.status === 'OFF' ? 'off' : 'coming soon'})`,
        })),
      ),
    )
  }, [n.kind, supabase])
  const [cfg, setCfg] = useState<NodeConfig>({
    ...(n.config || {}),
    headers:
      typeof n.config?.headers === 'object' && n.config?.headers
        ? JSON.stringify(n.config.headers)
        : n.config?.headers || '',
  })
  const set = (p: Partial<NodeConfig>) => setCfg(x => ({ ...x, ...p }))
  const isStep = STEP_KINDS.includes(n.kind)
  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  async function save() {
    const { conf, problem } = savedConfig(n.kind, cfg, s.name)
    if (problem || !conf) {
      flash(problem || '', false)
      return
    }
    setBusy(true)
    await beforeSave()
    let error: { message: string } | null = null
    if (isStep && step) {
      ;({ error } = await updateStep(supabase, step.id, {
        name: s.name.trim(),
        description: s.description.trim() || null,
        phase_id: s.phase_id || step.phase_id,
        sla_hours: s.sla ? Number(s.sla) : null,
        is_optional: s.optional,
        is_external: s.external,
        dependency_mode: s.mode,
        tool_type: s.tool || null,
      }))
    }
    if (!error)
      ({ error } = await updateNode(supabase, n.id, { label: isStep ? null : label.trim() || null, config: conf }))
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    onSaved()
  }

  return {
    ...props,
    templates: props.templates || [],
    knowledge: props.knowledge || [],
    toast,
    busy,
    label,
    setLabel,
    s,
    setS,
    toolOpts,
    cfg,
    set,
    isStep,
    origin,
    save,
  }
}
export type NodeEditor = ReturnType<typeof useNodeEditor>
