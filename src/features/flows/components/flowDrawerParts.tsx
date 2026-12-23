'use client'

import { Field, Input, C, Select, Btn } from '@/shared/ui/kit'
import { asksFirst } from '../lib/agentTools'
import { Chips, type AgentTool, type ListRow, type NodeConfig } from './flowShared'

export function OutKey({ cfg, set, hint }: { cfg: NodeConfig; set: (p: Partial<NodeConfig>) => void; hint: string }) {
  return (
    <Field label="NAME FOR THE RESULT">
      <Input value={cfg.out_key || ''} onChange={e => set({ out_key: e.target.value })} placeholder="e.g. invoice" />
      <div style={{ fontSize: 13, color: C.faint, marginTop: 4 }}>
        Later boxes use it as <code>{`{{vars.${cfg.out_key || 'result'}.${hint}}}`}</code>, and arrow rules can test it.
      </div>
    </Field>
  )
}

export function Limits({
  cfg,
  set,
  agent,
}: {
  cfg: NodeConfig
  set: (p: Partial<NodeConfig>) => void
  agent?: boolean
}) {
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: agent ? '1fr 1fr 1fr' : '1fr', gap: 10 }}>
        {agent && (
          <Field label="MAX ACTIONS">
            <Input
              type="number"
              min={1}
              max={20}
              value={cfg.max_steps ?? 5}
              onChange={e => set({ max_steps: Number(e.target.value) })}
            />
          </Field>
        )}
        {agent && (
          <Field label="MAX COST (USD)">
            <Input
              type="number"
              min={0.01}
              step={0.05}
              value={cfg.max_cost ?? 0.5}
              onChange={e => set({ max_cost: Number(e.target.value) })}
            />
          </Field>
        )}
        <Field label="FALLBACK BELOW CONFIDENCE">
          <Input
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={cfg.min_confidence ?? 0.6}
            onChange={e => set({ min_confidence: Number(e.target.value) })}
          />
        </Field>
      </div>
      <div style={{ fontSize: 13, color: C.faint, marginTop: -6 }}>
        When the AI is less sure than this, fails, hits a limit or no AI key is saved, the run takes this box's FALLBACK
        arrow (for example to a person).
      </div>
      <OutKey cfg={cfg} set={set} hint={agent ? 'answer' : cfg.categories ? 'category' : 'field'} />
    </>
  )
}

export function ListEditor({
  label,
  items,
  set,
  blank,
  cols,
}: {
  label: string
  items: ListRow[]
  set: (v: ListRow[]) => void
  blank: ListRow
  cols: { k: string; ph?: string; w: string; options?: { value: string; label: string }[] }[]
}) {
  const upd = (i: number, k: string, v: string) => set(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  return (
    <Field label={label}>
      <div style={{ display: 'grid', gap: 6 }}>
        {items.map((it, i) => (
          <div
            key={i}
            style={{
              display: 'grid',
              gridTemplateColumns: `${cols.map(c => c.w).join(' ')} 28px`,
              gap: 6,
              alignItems: 'center',
            }}
          >
            {cols.map(c =>
              c.options ? (
                <Select
                  key={c.k}
                  value={it[c.k] || c.options[0].value}
                  onChange={v => upd(i, c.k, v)}
                  options={c.options}
                />
              ) : (
                <Input key={c.k} value={it[c.k] || ''} placeholder={c.ph} onChange={e => upd(i, c.k, e.target.value)} />
              ),
            )}
            <button
              type="button"
              aria-label="Remove"
              onClick={() => set(items.filter((_, j) => j !== i))}
              style={{ cursor: 'pointer', border: 'none', background: 'none', color: C.red }}
            >
              ✕
            </button>
          </div>
        ))}
        <div>
          <Btn small variant="ghost" color={C.purple} onClick={() => set([...items, { ...blank }])}>
            + ADD
          </Btn>
        </div>
      </div>
    </Field>
  )
}

const TOOL_TYPES = [
  { value: 'lookup', label: 'Look up a shipment' },
  { value: 'knowledge', label: 'Search organization documents' },
  { value: 'email', label: 'Send an email' },
  { value: 'notify', label: 'Message a team (in-app)' },
  { value: 'webhook', label: 'Call another app (web address)' },
]

function AskFirst({ tool, set }: { tool: AgentTool; set: (v: boolean) => void }) {
  const asks = asksFirst(tool)
  return (
    <label
      style={{
        display: 'flex',
        gap: 6,
        alignItems: 'center',
        fontSize: 13,
        color: asks ? C.amber : C.sec,
        whiteSpace: 'nowrap',
      }}
    >
      <input type="checkbox" checked={asks} onChange={e => set(e.target.checked)} />
      Ask a person first
    </label>
  )
}

export function AgentTools({
  tools,
  set,
  depts,
}: {
  tools: AgentTool[]
  set: (v: AgentTool[]) => void
  depts: { id: string; name: string }[]
}) {
  const upd = (i: number, p: Partial<AgentTool>) => set(tools.map((x, j) => (j === i ? { ...x, ...p } : x)))
  return (
    <Field label="TOOLS IT MAY USE (ITS HANDS)">
      <div style={{ display: 'grid', gap: 8 }}>
        {tools.map((t, i) => (
          <div
            key={i}
            style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, display: 'grid', gap: 8 }}
          >
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                <Select
                  value={t.type || 'lookup'}
                  onChange={v => upd(i, { type: v, approval: undefined })}
                  options={TOOL_TYPES}
                />
              </div>
              <AskFirst tool={t} set={approval => upd(i, { approval })} />
              <button
                type="button"
                aria-label="Remove tool"
                onClick={() => set(tools.filter((_, j) => j !== i))}
                style={{ cursor: 'pointer', border: 'none', background: 'none', color: C.red }}
              >
                ✕
              </button>
            </div>
            {t.type === 'webhook' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 8 }}>
                  <Input
                    value={t.name || ''}
                    placeholder="Name, e.g. Check inventory"
                    onChange={e => upd(i, { name: e.target.value })}
                  />
                  <Select
                    value={t.method || 'POST'}
                    onChange={v => upd(i, { method: v })}
                    options={[
                      { value: 'POST', label: 'POST' },
                      { value: 'GET', label: 'GET' },
                    ]}
                  />
                </div>
                <Input value={t.url || ''} placeholder="https://…" onChange={e => upd(i, { url: e.target.value })} />
                <Input
                  value={t.description || ''}
                  placeholder="What it does, so the AI knows when to use it"
                  onChange={e => upd(i, { description: e.target.value })}
                />
              </>
            )}
            {t.type === 'email' && (
              <div style={{ fontSize: 13, color: C.faint }}>
                Goes only to the addresses and domains that are allowed under AI SETTINGS.
              </div>
            )}
            {t.type === 'notify' && (
              <Chips items={depts} value={t.department_ids || []} set={v => upd(i, { department_ids: v })} />
            )}
          </div>
        ))}
        <div>
          <Btn small variant="ghost" color={C.purple} onClick={() => set([...tools, { type: 'lookup' }])}>
            + ADD TOOL
          </Btn>
        </div>
        <div style={{ fontSize: 13, color: C.faint }}>
          Emails and calls to other apps ask a person first, unless you untick it: the run pauses and a logistics
          manager allows or refuses that exact action.
        </div>
      </div>
    </Field>
  )
}
