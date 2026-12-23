import type { NodeEditor } from './useNodeEditor'
import { C, Field, Input, Select } from '@/shared/ui/kit'
import { Chips, VarInput } from './flowShared'
import { AgentTools, Limits, ListEditor, OutKey } from './flowDrawerParts'

export function AiAgentFields({ m }: { m: NodeEditor }) {
  const { depts, vars, knowledge, cfg, set } = m
  return (
    <>
      <Field label="GOAL (PLAIN WORDS)" required>
        <VarInput
          area
          rows={4}
          groups={vars}
          value={cfg.goal || ''}
          onChange={v => set({ goal: v })}
          placeholder={'e.g. Check the status of shipment {{trigger.reference}} and write the customer a short update.'}
        />
      </Field>
      <AgentTools tools={cfg.tools || []} set={v => set({ tools: v })} depts={depts} />
      <Field label="ORGANIZATION DOCUMENTS IT MAY USE">
        <Chips
          items={knowledge.map(k => ({ id: k.id, name: k.title }))}
          value={cfg.knowledge_ids || []}
          set={v => set({ knowledge_ids: v })}
        />
      </Field>
      <Field label="REMEMBER EARLIER CONVERSATIONS WITH (OPTIONAL)">
        <VarInput
          groups={vars}
          value={cfg.memory_key || ''}
          onChange={v => set({ memory_key: v })}
          placeholder="e.g. {{trigger.email}} remembers each customer separately"
        />
      </Field>
      <Limits cfg={cfg} set={set} agent />
    </>
  )
}

export function AiRouterFields({ m }: { m: NodeEditor }) {
  const { vars, cfg, set } = m
  return (
    <>
      <Field label="TEXT TO READ" required>
        <VarInput
          area
          rows={3}
          groups={vars}
          value={cfg.text || ''}
          onChange={v => set({ text: v })}
          placeholder="e.g. {{trigger.subject}} {{trigger.body}}"
        />
      </Field>
      <ListEditor
        label="CATEGORIES"
        items={cfg.categories || []}
        set={v => set({ categories: v })}
        blank={{ name: '', description: '' }}
        cols={[
          { k: 'name', ph: 'Name, e.g. Billing question', w: '1fr' },
          { k: 'description', ph: 'When to choose it (optional)', w: '1.4fr' },
        ]}
      />
      <div style={{ fontSize: 13, color: C.faint }}>
        After saving, click each arrow label coming out of this box and choose its category. Add a FALLBACK arrow for
        unsure cases.
      </div>
      <Limits cfg={cfg} set={set} />
    </>
  )
}

export function AiExtractFields({ m }: { m: NodeEditor }) {
  const { vars, cfg, set } = m
  return (
    <>
      <Field label="TEXT OR FILE TO READ" required>
        <VarInput
          area
          rows={3}
          groups={vars}
          value={cfg.text || ''}
          onChange={v => set({ text: v })}
          placeholder="e.g. {{trigger.body}} or a link to a PDF invoice"
        />
      </Field>
      <ListEditor
        label="FIELDS TO PULL OUT"
        items={cfg.fields || []}
        set={v => set({ fields: v })}
        blank={{ key: '', label: '', type: 'string' }}
        cols={[
          { k: 'key', ph: 'key, e.g. invoice_no', w: '1fr' },
          { k: 'label', ph: 'Label, e.g. Invoice number', w: '1.2fr' },
          {
            k: 'type',
            w: '110px',
            options: [
              { value: 'string', label: 'Text' },
              { value: 'number', label: 'Number' },
              { value: 'date', label: 'Date' },
              { value: 'boolean', label: 'Yes / No' },
            ],
          },
        ]}
      />
      <Limits cfg={cfg} set={set} />
    </>
  )
}

export function AiWriteFields({ m }: { m: NodeEditor }) {
  const { vars, cfg, set } = m
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Field label="WHAT TO WRITE">
          <Select
            value={cfg.style || 'summary'}
            onChange={v => set({ style: v })}
            options={[
              { value: 'summary', label: 'A summary' },
              { value: 'reply', label: 'A reply to send' },
              { value: 'translate', label: 'A translation' },
              { value: 'free', label: 'Anything (follow the instruction)' },
            ]}
          />
        </Field>
        <Field label="LANGUAGE">
          <Input
            value={cfg.language || ''}
            onChange={e => set({ language: e.target.value })}
            placeholder="e.g. Arabic, English, French"
          />
        </Field>
      </div>
      <Field label="INSTRUCTION" required>
        <VarInput
          area
          rows={4}
          groups={vars}
          value={cfg.instruction || ''}
          onChange={v => set({ instruction: v })}
          placeholder={'e.g. Summarise the customer email {{trigger.body}} in three lines for the operations team.'}
        />
      </Field>
      <OutKey cfg={cfg} set={set} hint="text" />
    </>
  )
}

export function AiGuardFields({ m }: { m: NodeEditor }) {
  const { vars, cfg, set } = m
  return (
    <>
      <Field label="TEXT TO CHECK" required>
        <VarInput
          area
          rows={3}
          groups={vars}
          value={cfg.text || ''}
          onChange={v => set({ text: v })}
          placeholder="e.g. {{vars.reply.text}}"
        />
      </Field>
      <Field label="BLOCK IT WHEN IT HAS">
        <div style={{ display: 'grid', gap: 6, fontSize: 13, color: C.sec }}>
          {(
            [
              ['secrets', 'Passwords or secret keys (checked without AI)'],
              ['cards', 'Card or account numbers (checked without AI)'],
              ['made_up', 'Made-up facts not found in the run data or documents'],
              ['tone', 'Rude or unprofessional language'],
              ['personal', 'Personal data (ID numbers, private addresses)'],
            ] as const
          ).map(([k, l]) => (
            <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={k === 'personal' ? !!cfg.checks?.personal : cfg.checks?.[k] !== false}
                onChange={e => set({ checks: { ...(cfg.checks || {}), [k]: e.target.checked } })}
              />
              {l}
            </label>
          ))}
        </div>
      </Field>
      <Field label="BLOCKED WORDS (COMMA-SEPARATED)">
        <Input
          value={Array.isArray(cfg.checks?.words) ? cfg.checks.words.join(', ') : cfg.checks?.words || ''}
          onChange={e => set({ checks: { ...(cfg.checks || {}), words: e.target.value } })}
        />
      </Field>
      <Field label="YOUR OWN RULE (OPTIONAL)">
        <Input
          value={cfg.checks?.custom || ''}
          onChange={e => set({ checks: { ...(cfg.checks || {}), custom: e.target.value } })}
          placeholder="e.g. Never promise a delivery date"
        />
      </Field>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: C.sec }}>
        <input type="checkbox" checked={cfg.ai_check !== false} onChange={e => set({ ai_check: e.target.checked })} />
        Also ask the AI (needed for facts, tone and your own rule)
      </label>
      <OutKey cfg={cfg} set={set} hint="safe" />
    </>
  )
}
