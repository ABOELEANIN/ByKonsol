'use client'
import { Btn, C, Drawer, Field, Input, TextArea } from '@/shared/ui/kit'
import type { ToolDraft, ToolUsage } from '../../lib/toolSpec'
import { ToolAddress, ToolLooks, ToolNames, ToolPlaces } from './ToolBasics'
import { ToolFields, ToolRules } from './ToolLists'
import { area } from './parts'
import { useToolDraft, type Flash, type ToolDraftState } from './useToolDraft'

function AskAi({ m }: { m: ToolDraftState }) {
  return (
    <div
      style={{
        border: `1px dashed ${C.purple}66`,
        borderRadius: 8,
        padding: 10,
        display: 'flex',
        gap: 8,
        alignItems: 'center',
      }}
    >
      <div style={{ flex: 1 }}>
        <Input
          value={m.ask}
          onChange={e => m.setAsk(e.target.value)}
          placeholder="Ask the AI to change this tool, e.g. add rules for the VGM declaration"
        />
      </div>
      <Btn small color={C.purple} disabled={m.aiBusy || m.ask.trim().length < 4} onClick={m.improve}>
        {m.aiBusy ? 'WORKING…' : '✦ IMPROVE'}
      </Btn>
    </div>
  )
}

function Instructions({ m }: { m: ToolDraftState }) {
  const { t } = m
  return (
    <Field label={t.kind === 'AI' ? 'INSTRUCTIONS FOR THE AI' : 'INSTRUCTIONS FOR THE PERSON USING IT'}>
      <TextArea
        rows={4}
        value={t.instructions || ''}
        onChange={e => m.set({ instructions: e.target.value })}
        style={area}
      />
    </Field>
  )
}

type Props = { tool: ToolDraft; usage?: ToolUsage; onClose: () => void; onSaved: () => void; flash: Flash }

export function ToolDrawer({ tool, usage, onClose, onSaved, flash }: Props) {
  const m = useToolDraft(tool, onSaved, flash)
  const { t } = m
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={m.isNew ? 'NEW TOOL' : 'EDIT TOOL'}
      title={(t.name || 'Tool').toUpperCase()}
      width={720}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={m.busy} onClick={m.save}>
            {m.busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <AskAi m={m} />
      <ToolNames m={m} steps={usage?.steps || 0} />
      <ToolLooks m={m} />
      <ToolAddress m={m} />
      <ToolPlaces m={m} />
      <Instructions m={m} />
      {t.kind !== 'LINK' && t.kind !== 'BUILT_IN' && <ToolFields m={m} />}
      {t.kind !== 'LINK' && <ToolRules m={m} />}
    </Drawer>
  )
}
