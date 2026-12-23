'use client'

import { Btn, C, Drawer, Field, Input } from '@/shared/ui/kit'
import { KIND, Rules } from './flowShared'
import { EmailFields, NotifyFields, SubflowFields, WaitFields, WebhookFields } from './NodeActions'
import { AiAgentFields, AiExtractFields, AiGuardFields, AiRouterFields, AiWriteFields } from './NodeAi'
import { StartFields } from './NodeStart'
import { StepFields } from './NodeStep'
import { useNodeEditor, type NodeDrawerProps } from './useNodeEditor'

const FIELDS: Record<string, typeof WaitFields | undefined> = {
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
  const { n, steps, fields, readOnly, onClose, onDelete, toast, busy, label, setLabel, s, cfg, set, isStep, save } = m
  const k = KIND[n.kind]
  const KindFields = FIELDS[n.kind]
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={readOnly ? `${k.label} · VIEW ONLY` : k.label}
      title={((isStep ? s.name : label) || k.label).toUpperCase()}
      width={540}
      footer={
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
      }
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
        {n.kind === 'START' && <StartFields m={m} />}
        {isStep && <StepFields m={m} />}
        {!isStep && n.kind !== 'START' && (
          <Field label="LABEL">
            <Input value={label} onChange={e => setLabel(e.target.value)} />
          </Field>
        )}
        {n.kind === 'CONDITION' && (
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
        )}
        {KindFields && <KindFields m={m} />}
      </fieldset>
    </Drawer>
  )
}
