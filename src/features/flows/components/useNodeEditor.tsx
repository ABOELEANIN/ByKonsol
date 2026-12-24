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

/** The step of a box as its drawer shows it, and as it is saved */
const stepForm = (step?: Step) => ({
  ...{
    name: '',
    description: '',
    phase_id: '',
    sla: '',
    optional: false,
    external: false,
    mode: 'ALL' as Step['dependency_mode'],
    tool: '',
  },
  ...(step && {
    name: step.name || '',
    description: step.description || '',
    phase_id: step.phase_id || '',
    sla: step.sla_hours?.toString() || '',
    optional: !!step.is_optional,
    external: !!step.is_external,
    mode: step.dependency_mode || 'ALL',
    tool: step.tool_type || '',
  }),
})
const stepRow = (s: ReturnType<typeof stepForm>, step: Step) => ({
  name: s.name.trim(),
  description: s.description.trim() || null,
  phase_id: s.phase_id || step.phase_id,
  sla_hours: s.sla ? Number(s.sla) : null,
  is_optional: s.optional,
  is_external: s.external,
  dependency_mode: s.mode,
  tool_type: s.tool || null,
})
/** The settings of a box; the headers of a web request are typed as one text */
const configForm = (config: WNode['config']): NodeConfig => {
  const headers = config?.headers || ''
  return { ...config, headers: typeof headers === 'object' ? JSON.stringify(headers) : headers }
}

/** The tools a step can have; one that is not active says so */
function useTools(isStep: boolean) {
  const [supabase] = useState(() => createClient())
  const [tools, setTools] = useState<{ value: string; label: string; group?: string }[]>([])
  useEffect(() => {
    if (!isStep) return
    systemTools(supabase).then(({ data }) =>
      setTools(
        (data || []).map(t => ({
          value: t.code,
          label: t.status === 'ACTIVE' ? t.name : `${t.name} (${t.status === 'OFF' ? 'off' : 'coming soon'})`,
        })),
      ),
    )
  }, [isStep, supabase])
  return tools
}

/** What is typed in the drawer of a box, and how it is saved. */
export function useNodeEditor(props: NodeDrawerProps) {
  const { n, step, beforeSave, onSaved } = props
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [label, setLabel] = useState(n.label || '')
  const isStep = STEP_KINDS.includes(n.kind)
  const [s, setS] = useState(() => stepForm(step))
  const toolOpts = useTools(isStep)
  const [cfg, setCfg] = useState(() => configForm(n.config))
  const set = (p: Partial<NodeConfig>) => setCfg(x => ({ ...x, ...p }))
  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  /** The step first; when it is refused the box stays as it was */
  async function store(config: NodeConfig) {
    if (isStep && step) {
      const { error } = await updateStep(supabase, step.id, stepRow(s, step))
      if (error) return error
    }
    return (await updateNode(supabase, n.id, { label: isStep ? null : label.trim() || null, config })).error
  }
  async function save() {
    const { conf, problem } = savedConfig(n.kind, cfg, s.name)
    if (problem || !conf) {
      flash(problem || '', false)
      return
    }
    setBusy(true)
    await beforeSave()
    const error = await store(conf)
    setBusy(false)
    if (error) flash(errMsg(error), false)
    else onSaved()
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
