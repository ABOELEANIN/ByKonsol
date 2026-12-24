'use client'

import { Btn, C, Drawer, Field, Input } from '@/shared/ui/kit'
import { KIND, Rules } from './flowShared'
import { EmailFields, NotifyFields, SubflowFields, WaitFields, WebhookFields } from './NodeActions'
import { AiAgentFields, AiExtractFields, AiGuardFields, AiRouterFields, AiWriteFields } from './NodeAi'
import { StartFields } from './NodeStart'
import { StepFields } from './NodeStep'
import { useNodeEditor, type NodeDrawerProps, type NodeEditor } from './useNodeEditor'

type Part = { m: NodeEditor }
const Buttons = ({ m: { n, readOnly, busy, onDelete, onClose, isStep, s, save } }: Part) => (
  <>
    {n.kind !== 'START' && !readOnly && (
      <Btn
        variant="ghost"
        color={C.red}
        disabled={busy}
        onClick={() => {
          if (window.confirm('Remove this box? The boxes before and after it are joined.')) onDelete()
        }}
      >
        DELETE
      </Btn>
    )}
    <span style={{ flex: 1 }} />
    <Btn variant="ghost" color={C.muted} onClick={onClose}>
      {readOnly ? 'CLOSE' : 'CANCEL'}
    </Btn>
    {!readOnly && (
      <Btn disabled={busy || (isStep && !s.name.trim())} onClick={save}>
        {busy ? 'SAVING…' : 'SAVE'}
      </Btn>
    )}
  </>
)
const ConditionFields = ({ m: { readOnly, cfg, set, steps, fields } }: Part) => (
  <Rules
    readOnly={readOnly}
    rules={cfg.rules || []}
    setRules={r => set({ rules: r })}
    match={cfg.match || 'ALL'}
    setMatch={m => set({ match: m })}
    steps={steps}
    fields={fields}
    yesText="GO DOWN THE YES PATH WHEN"
  />
)
const LabelField = ({ m: { label, setLabel } }: Part) => (
  <Field label="LABEL">
    <Input value={label} onChange={e => setLabel(e.target.value)} />
  </Field>
)

const FIELDS: Record<string, typeof WaitFields | undefined> = {
  START: StartFields,
  CONDITION: ConditionFields,
  WAIT: WaitFields,
  EMAIL: EmailFields,
  WEBHOOK: WebhookFields,
  NOTIFY: NotifyFields,
  SUBFLOW: SubflowFields,
  AI_AGENT: AiAgentFields,
  AI_ROUTER: AiRouterFields,
  AI_EXTRACT: AiExtractFields,
  AI_WRITE: AiWriteFields,
  AI_GUARD: AiGuardFields,
}

export function NodeDrawer(props: NodeDrawerProps) {
  const m = useNodeEditor(props)
  const { n, readOnly, onClose, toast, label, s, isStep } = m
  const k = KIND[n.kind]
  const KindFields = FIELDS[n.kind]
  const name = isStep ? s.name : label
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={readOnly ? `${k.label} · VIEW ONLY` : k.label}
      title={(name || k.label).toUpperCase()}
      width={540}
      footer={<Buttons m={m} />}
    >
      {toast}
      <fieldset
        disabled={readOnly}
        style={{
          border: 'none',
          padding: 0,
          margin: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          minWidth: 0,
        }}
      >
        <div style={{ fontSize: 13, color: C.muted }}>{k.hint}</div>
        {isStep ? <StepFields m={m} /> : n.kind !== 'START' && <LabelField m={m} />}
        {KindFields && <KindFields m={m} />}
      </fieldset>
    </Drawer>
  )
}
