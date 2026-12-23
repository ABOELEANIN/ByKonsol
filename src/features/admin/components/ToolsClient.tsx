'use client'
import { errorText } from '@/shared/lib/format'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { deleteSystemTool, insertSystemTool, systemTools, updateSystemTool } from '../data/tables'
import { toolUsage } from '../data/admin'
import { Badge, Btn, C, Drawer, Empty, Field, Input, PageHeader, Select, errMsg, mono, useToast } from '@/shared/ui/kit'
import {
  FIELD_TYPES,
  MODULES,
  TOOL_KINDS,
  TOOL_STATUS,
  toCode,
  toKey,
  type SystemTool,
  type ToolCheck,
  type ToolField,
} from '@/lib/tools'
import { rowsOf } from '@/shared/lib/answers'

type Usage = { code: string; steps: number; templates: number; runs: number }
const blank = (): Partial<SystemTool> => ({
  code: '',
  name: '',
  description: '',
  color: '#38BDF8',
  icon: '◎',
  status: 'ACTIVE',
  kind: 'FORM',
  route: '',
  url: '',
  instructions: '',
  fields: [],
  checks: [],
  modules: [],
  show_on_shipment: true,
  sort: 100,
})
const area = {
  width: '100%',
  boxSizing: 'border-box' as const,
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: 9,
  fontFamily: mono,
  fontSize: 13,
}

export default function ToolsClient() {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [tools, setTools] = useState<SystemTool[]>([])
  const [usage, setUsage] = useState<Record<string, Usage>>({})
  const [loading, setLoading] = useState(true)
  const [edit, setEdit] = useState<Partial<SystemTool> | null>(null)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('')
  const [aiOpen, setAiOpen] = useState(false)

  const load = useCallback(async () => {
    const [t, u] = await Promise.all([systemTools(supabase), toolUsage(supabase)])
    if (t.error) flash(errMsg(t.error), false)
    setTools(rowsOf<SystemTool>(t.data))
    setUsage(Object.fromEntries(((u.data || []) as Usage[]).map(x => [x.code, x])))
    setLoading(false)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load()
  }, [load])

  const shown = useMemo(
    () =>
      tools.filter(
        t =>
          (!filter || t.status === filter) &&
          (!q || `${t.name} ${t.code} ${t.description || ''}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [tools, q, filter],
  )

  async function remove(t: SystemTool) {
    const u = usage[t.code]
    const where =
      u && (u.steps || u.runs)
        ? `\n\nIt is used by ${u.steps} step(s) in ${u.templates} workflow(s) and has ${u.runs} saved result(s). Those steps will no longer show a tool, and the saved results are deleted.`
        : ''
    if (!window.confirm(`Delete the tool "${t.name}"?${where}\n\nThis cannot be undone.`)) return
    const { error } = await deleteSystemTool(supabase, t.id)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash('Tool deleted')
    load()
  }
  async function setStatus(t: SystemTool, status: SystemTool['status']) {
    const { error } = await updateSystemTool(supabase, t.id, { status })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    load()
  }

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <PageHeader
        kicker="SETTINGS"
        title="SYSTEM TOOLS"
        sub="The tools steps can use on a shipment. Create, change, switch off or delete any of them."
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn variant="ghost" color={C.purple} onClick={() => setAiOpen(true)}>
              ✦ CREATE WITH AI
            </Btn>
            <Btn onClick={() => setEdit(blank())}>+ NEW TOOL</Btn>
          </div>
        }
      />

      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search tools" />
        </div>
        <div style={{ width: 180 }}>
          <Select
            value={filter}
            onChange={setFilter}
            placeholder="All statuses"
            options={TOOL_STATUS.map(s => ({ value: s.value, label: s.label }))}
          />
        </div>
      </div>

      {loading ? (
        <Empty>LOADING…</Empty>
      ) : shown.length === 0 ? (
        <Empty>{tools.length ? 'NO TOOL MATCHES' : 'NO TOOLS YET. CREATE THE FIRST ONE.'}</Empty>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {shown.map(t => {
            const st = TOOL_STATUS.find(s => s.value === t.status)!
            const u = usage[t.code]
            return (
              <div
                key={t.id}
                style={{
                  background: C.surface,
                  border: `1px solid ${C.border}`,
                  borderLeft: `3px solid ${t.color}`,
                  borderRadius: 10,
                  padding: '14px 18px',
                  display: 'flex',
                  gap: 14,
                  alignItems: 'center',
                  opacity: t.status === 'OFF' ? 0.6 : 1,
                }}
              >
                <span
                  aria-hidden
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    display: 'grid',
                    placeItems: 'center',
                    background: `${t.color}1f`,
                    color: t.color,
                    fontSize: 16,
                    flexShrink: 0,
                  }}
                >
                  {t.icon}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                    <span style={{ fontFamily: mono, fontWeight: 700, fontSize: 14, color: C.text }}>{t.name}</span>
                    <code style={{ fontSize: 11, color: C.faint }}>{t.code}</code>
                    <Badge color={st.color}>{st.label.toUpperCase()}</Badge>
                    <Badge color={C.sec}>{TOOL_KINDS.find(k => k.value === t.kind)?.label.toUpperCase()}</Badge>
                    {t.modules.length > 0 && <Badge color={C.blue}>{t.modules.join(' ')}</Badge>}
                  </div>
                  <div style={{ fontSize: 13, color: C.sec }}>{t.description}</div>
                  <div style={{ fontSize: 12, color: C.faint, marginTop: 4 }}>
                    {t.fields.length} field{t.fields.length === 1 ? '' : 's'}, {t.checks.length} rule
                    {t.checks.length === 1 ? '' : 's'}
                    {u
                      ? ` · used by ${u.steps} step${u.steps === 1 ? '' : 's'} in ${u.templates} workflow${u.templates === 1 ? '' : 's'} · ${u.runs} result${u.runs === 1 ? '' : 's'}`
                      : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <div style={{ width: 130 }}>
                    <Select
                      value={t.status}
                      onChange={v => setStatus(t, v as SystemTool['status'])}
                      options={TOOL_STATUS.map(s => ({ value: s.value, label: s.label }))}
                    />
                  </div>
                  <Btn small variant="ghost" onClick={() => setEdit(t)}>
                    EDIT
                  </Btn>
                  <Btn
                    small
                    variant="ghost"
                    color={C.sec}
                    onClick={() =>
                      setEdit({
                        ...t,
                        id: undefined,
                        code: `${t.code}_COPY`.slice(0, 40),
                        name: `${t.name} (copy)`,
                        is_system: false,
                      })
                    }
                  >
                    DUPLICATE
                  </Btn>
                  <Btn small variant="ghost" color={C.red} onClick={() => remove(t)}>
                    DELETE
                  </Btn>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {edit && (
        <ToolDrawer
          tool={edit}
          usage={edit.code ? usage[edit.code] : undefined}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            load()
            flash('Tool saved')
          }}
          flash={flash}
        />
      )}
      {aiOpen && (
        <AiDraft
          onClose={() => setAiOpen(false)}
          onDraft={spec => {
            setAiOpen(false)
            setEdit({ ...blank(), ...spec })
          }}
        />
      )}
    </div>
  )
}

/** A tool as the AI drafts it: loose, checked field by field. */
type AiSpec = {
  name?: string
  code?: string
  description?: string
  kind?: string
  url?: string
  instructions?: string
  icon?: string
  color?: string
  modules?: string[]
  fields?: { key?: string; label?: string; type?: string; options?: unknown; required?: boolean }[]
  checks?: { category?: string; rule?: string }[]
}

function cleanSpec(spec: AiSpec): Partial<SystemTool> {
  return {
    name: spec.name,
    code: toCode(spec.code || spec.name || ''),
    description: spec.description || '',
    kind: ['FORM', 'CHECKLIST', 'AI', 'LINK'].includes(spec.kind ?? '') ? (spec.kind as SystemTool['kind']) : 'FORM',
    url: spec.url || '',
    instructions: spec.instructions || '',
    icon: (spec.icon || '◎').slice(0, 2),
    color: /^#[0-9a-f]{6}$/i.test(spec.color || '') ? spec.color : '#38BDF8',
    modules: (spec.modules || []).filter((m: string) => MODULES.includes(m)),
    fields: (spec.fields || []).map(f => ({
      key: toKey(f.key || f.label || ''),
      label: f.label ?? '',
      type: f.type && FIELD_TYPES.includes(f.type) ? f.type : 'TEXT',
      options: (f.options as string[] | undefined) || undefined,
      required: !!f.required,
    })),
    checks: (spec.checks || []).map(c => ({ category: c.category ?? '', rule: c.rule ?? '' })),
  }
}

async function callAi(body: Record<string, unknown>) {
  const r = await fetch('/api/tools/ai', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const j = await r.json().catch(() => ({ ok: false, error: 'No answer' }))
  if (!j.ok) throw new Error(j.error)
  return j
}

function AiDraft({ onClose, onDraft }: { onClose: () => void; onDraft: (s: Partial<SystemTool>) => void }) {
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function go() {
    setBusy(true)
    setErr('')
    try {
      const j = await callAi({ mode: 'draft', prompt })
      onDraft(cleanSpec(j.spec))
    } catch (e) {
      setErr(errorText(e))
    }
    setBusy(false)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="AI ASSISTANCE"
      title="DESCRIBE THE TOOL"
      width={560}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn color={C.purple} disabled={busy || prompt.trim().length < 8} onClick={go}>
            {busy ? 'DRAFTING…' : 'DRAFT IT'}
          </Btn>
        </>
      }
    >
      <div style={{ fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
        Say what the tool should do. The AI drafts its fields and rules; nothing is saved until the draft is reviewed
        and saved.
      </div>
      <textarea
        rows={7}
        autoFocus
        value={prompt}
        onChange={e => setPrompt(e.target.value)}
        style={area}
        placeholder="e.g. A certificate of origin checker for exports to the EU: the exporter, consignee, HS codes and invoice number must match the commercial invoice, and the form must be stamped by the chamber."
      />
      {err && <div style={{ color: C.red, fontSize: 13 }}>{err}</div>}
    </Drawer>
  )
}

function ToolDrawer({
  tool,
  usage,
  onClose,
  onSaved,
  flash,
}: {
  tool: Partial<SystemTool>
  usage?: Usage
  onClose: () => void
  onSaved: () => void
  flash: (m: string, ok?: boolean) => void
}) {
  const supabase = createClient()
  const [t, setT] = useState<Partial<SystemTool>>({
    ...tool,
    fields: [...(tool.fields || [])],
    checks: [...(tool.checks || [])],
    modules: [...(tool.modules || [])],
  })
  const [busy, setBusy] = useState(false)
  const [aiAsk, setAiAsk] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const set = (p: Partial<SystemTool>) => setT(x => ({ ...x, ...p }))
  const isNew = !tool.id
  const codeChanged = !isNew && tool.code !== t.code

  async function save() {
    const code = toCode(t.code || t.name || '')
    if (!t.name?.trim() || code.length < 2) {
      flash('A name and a code are needed', false)
      return
    }
    const fields = (t.fields || [])
      .filter(f => f.label?.trim())
      .map(f => ({
        ...f,
        key: toKey(f.key || f.label),
        label: f.label.trim(),
        options: f.type === 'DROPDOWN' ? (f.options || []).map(o => o.trim()).filter(Boolean) : undefined,
      }))
    const keys = fields.map(f => f.key)
    if (new Set(keys).size !== keys.length) {
      flash('Two fields have the same key', false)
      return
    }
    const row = {
      code,
      name: t.name.trim(),
      description: t.description?.trim() || null,
      color: t.color,
      icon: t.icon || '◎',
      status: t.status,
      kind: t.kind,
      route: t.kind === 'BUILT_IN' ? (t.route || '').trim() || null : null,
      url: t.kind === 'LINK' ? (t.url || '').trim() || null : null,
      instructions: t.instructions?.trim() || null,
      fields,
      checks: (t.checks || []).filter(c => c.rule?.trim()),
      modules: t.modules || [],
      show_on_shipment: !!t.show_on_shipment,
      sort: Number(t.sort) || 100,
    }
    if (row.kind === 'BUILT_IN' && !row.route) {
      flash('A built-in screen needs its route', false)
      return
    }
    if (row.kind === 'LINK' && !/^https?:\/\//.test(row.url || '')) {
      flash('A link needs a web address starting with https://', false)
      return
    }
    setBusy(true)
    const { error } = isNew ? await insertSystemTool(supabase, row) : await updateSystemTool(supabase, tool.id!, row)
    setBusy(false)
    if (error) {
      flash(/duplicate key/.test(error.message) ? 'Another tool already has this code' : errMsg(error), false)
      return
    }
    onSaved()
  }

  async function improve() {
    setAiBusy(true)
    try {
      const j = await callAi({ mode: 'draft', prompt: aiAsk, current: { ...t, id: undefined } })
      const s = cleanSpec(j.spec)
      setT(x => ({ ...x, ...s, code: isNew ? s.code : x.code }))
      setAiAsk('')
      flash('Draft updated. Review it, then save.')
    } catch (e) {
      flash(errorText(e), false)
    }
    setAiBusy(false)
  }

  const fields = t.fields || [],
    checks = t.checks || []
  const updF = (i: number, p: Partial<ToolField>) =>
    set({ fields: fields.map((f, j) => (j === i ? { ...f, ...p } : f)) })
  const updC = (i: number, p: Partial<ToolCheck>) =>
    set({ checks: checks.map((c, j) => (j === i ? { ...c, ...p } : c)) })
  const move = <T,>(arr: T[], i: number, d: number) => {
    const a = [...arr]
    const k = i + d
    if (k < 0 || k >= a.length) return a
    ;[a[i], a[k]] = [a[k], a[i]]
    return a
  }

  return (
    <Drawer
      open
      onClose={onClose}
      kicker={isNew ? 'NEW TOOL' : 'EDIT TOOL'}
      title={(t.name || 'Tool').toUpperCase()}
      width={720}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={busy} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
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
            value={aiAsk}
            onChange={e => setAiAsk(e.target.value)}
            placeholder="Ask the AI to change this tool, e.g. add rules for the VGM declaration"
          />
        </div>
        <Btn small color={C.purple} disabled={aiBusy || aiAsk.trim().length < 4} onClick={improve}>
          {aiBusy ? 'WORKING…' : '✦ IMPROVE'}
        </Btn>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 220px', gap: 10 }}>
        <Field label="NAME" required>
          <Input
            value={t.name || ''}
            onChange={e => set({ name: e.target.value, ...(isNew ? { code: toCode(e.target.value) } : {}) })}
          />
        </Field>
        <Field label="CODE" required>
          <Input value={t.code || ''} onChange={e => set({ code: e.target.value.toUpperCase() })} />
        </Field>
      </div>
      {codeChanged && usage?.steps ? (
        <div style={{ fontSize: 12, color: C.amber }}>
          The {usage.steps} step(s) using this tool move to the new code automatically.
        </div>
      ) : null}
      <Field label="WHAT IT DOES">
        <Input value={t.description || ''} onChange={e => set({ description: e.target.value })} />
      </Field>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 80px 90px 80px', gap: 10 }}>
        <Field label="TYPE">
          <Select
            value={t.kind || 'FORM'}
            onChange={v => set({ kind: v as SystemTool['kind'] })}
            options={TOOL_KINDS.map(k => ({ value: k.value, label: k.label }))}
          />
        </Field>
        <Field label="STATUS">
          <Select
            value={t.status || 'ACTIVE'}
            onChange={v => set({ status: v as SystemTool['status'] })}
            options={TOOL_STATUS.map(s => ({ value: s.value, label: s.label }))}
          />
        </Field>
        <Field label="ICON">
          <Input value={t.icon || ''} maxLength={2} onChange={e => set({ icon: e.target.value })} />
        </Field>
        <Field label="COLOUR">
          <input
            type="color"
            value={t.color || '#38BDF8'}
            onChange={e => set({ color: e.target.value })}
            style={{
              width: '100%',
              height: 38,
              background: 'transparent',
              border: `1px solid ${C.border}`,
              borderRadius: 6,
            }}
          />
        </Field>
        <Field label="ORDER">
          <Input type="number" value={t.sort ?? 100} onChange={e => set({ sort: Number(e.target.value) })} />
        </Field>
      </div>
      <div style={{ fontSize: 12, color: C.faint }}>{TOOL_KINDS.find(k => k.value === t.kind)?.hint}</div>
      {t.kind === 'BUILT_IN' && (
        <Field label="SCREEN (ROUTE UNDER THE SHIPMENT)">
          <Input value={t.route || ''} placeholder="e.g. bl-check" onChange={e => set({ route: e.target.value })} />
        </Field>
      )}
      {t.kind === 'LINK' && (
        <Field label="WEB ADDRESS">
          <Input
            value={t.url || ''}
            placeholder="https://tracking.example.com/?ref={{reference}}"
            onChange={e => set({ url: e.target.value })}
          />
        </Field>
      )}

      <Field label="SHOW ON SHIPMENTS">
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, color: C.sec }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={!!t.show_on_shipment}
              onChange={e => set({ show_on_shipment: e.target.checked })}
            />
            In the shipment's tools bar
          </label>
          <span style={{ color: C.faint }}>for</span>
          {MODULES.map(m => (
            <label key={m} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={(t.modules || []).includes(m)}
                onChange={e =>
                  set({
                    modules: e.target.checked ? [...(t.modules || []), m] : (t.modules || []).filter(x => x !== m),
                  })
                }
              />
              {m}
            </label>
          ))}
          <span style={{ color: C.faint }}>(none ticked = all)</span>
        </div>
      </Field>

      <Field label={t.kind === 'AI' ? 'INSTRUCTIONS FOR THE AI' : 'INSTRUCTIONS FOR THE PERSON USING IT'}>
        <textarea
          rows={4}
          value={t.instructions || ''}
          onChange={e => set({ instructions: e.target.value })}
          style={area}
        />
      </Field>

      {t.kind !== 'LINK' && t.kind !== 'BUILT_IN' && (
        <Field label={`FIELDS (${fields.length})`}>
          <div style={{ display: 'grid', gap: 6 }}>
            {fields.map((f, i) => (
              <div
                key={i}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.3fr 1fr 130px auto auto',
                  gap: 6,
                  alignItems: 'center',
                }}
              >
                <Input
                  value={f.label}
                  placeholder="Label"
                  onChange={e =>
                    updF(i, {
                      label: e.target.value,
                      ...(!f.key || f.key === toKey(f.label) ? { key: toKey(e.target.value) } : {}),
                    })
                  }
                />
                {f.type === 'DROPDOWN' ? (
                  <Input
                    value={(f.options || []).join(', ')}
                    placeholder="Choices, comma separated"
                    onChange={e => updF(i, { options: e.target.value.split(',') })}
                  />
                ) : (
                  <Input value={f.key} placeholder="key" onChange={e => updF(i, { key: e.target.value })} />
                )}
                <Select
                  value={f.type}
                  onChange={v => updF(i, { type: v })}
                  options={FIELD_TYPES.map(x => ({ value: x, label: x.replace('_', ' ') }))}
                />
                <label
                  style={{
                    fontSize: 12,
                    color: C.sec,
                    display: 'flex',
                    gap: 4,
                    alignItems: 'center',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={!!f.required}
                    onChange={e => updF(i, { required: e.target.checked })}
                  />
                  Required
                </label>
                <span style={{ display: 'flex', gap: 2 }}>
                  <IconBtn label="Move up" onClick={() => set({ fields: move(fields, i, -1) })}>
                    ↑
                  </IconBtn>
                  <IconBtn label="Move down" onClick={() => set({ fields: move(fields, i, 1) })}>
                    ↓
                  </IconBtn>
                  <IconBtn
                    label="Remove field"
                    color={C.red}
                    onClick={() => set({ fields: fields.filter((_, j) => j !== i) })}
                  >
                    ✕
                  </IconBtn>
                </span>
              </div>
            ))}
            <div>
              <Btn
                small
                variant="ghost"
                onClick={() => set({ fields: [...fields, { key: '', label: '', type: 'TEXT' }] })}
              >
                + ADD FIELD
              </Btn>
            </div>
          </div>
        </Field>
      )}

      {t.kind !== 'LINK' && (
        <Field label={`RULES TO CHECK (${checks.length})`}>
          <div style={{ display: 'grid', gap: 6 }}>
            {checks.map((c, i) => (
              <div
                key={i}
                style={{ display: 'grid', gridTemplateColumns: '160px 1fr auto', gap: 6, alignItems: 'center' }}
              >
                <Input
                  value={c.category}
                  placeholder="Category"
                  onChange={e => updC(i, { category: e.target.value })}
                />
                <Input
                  value={c.rule}
                  placeholder="Rule, e.g. Gross weight matches the packing list"
                  onChange={e => updC(i, { rule: e.target.value })}
                />
                <span style={{ display: 'flex', gap: 2 }}>
                  <IconBtn label="Move up" onClick={() => set({ checks: move(checks, i, -1) })}>
                    ↑
                  </IconBtn>
                  <IconBtn label="Move down" onClick={() => set({ checks: move(checks, i, 1) })}>
                    ↓
                  </IconBtn>
                  <IconBtn
                    label="Remove rule"
                    color={C.red}
                    onClick={() => set({ checks: checks.filter((_, j) => j !== i) })}
                  >
                    ✕
                  </IconBtn>
                </span>
              </div>
            ))}
            <div>
              <Btn small variant="ghost" onClick={() => set({ checks: [...checks, { category: '', rule: '' }] })}>
                + ADD RULE
              </Btn>
            </div>
          </div>
        </Field>
      )}
    </Drawer>
  )
}

function IconBtn({
  children,
  onClick,
  label,
  color = C.sec,
}: {
  children: React.ReactNode
  onClick: () => void
  label: string
  color?: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      style={{ cursor: 'pointer', border: 'none', background: 'none', color, fontSize: 13, padding: '2px 4px' }}
    >
      {children}
    </button>
  )
}
