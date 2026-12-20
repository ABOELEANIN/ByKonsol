'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Btn, C, Drawer, Field, Input, Select, errMsg, mono, useToast } from '@/components/ui/kit'
import {
  AI_PALETTE,
  BRANCHING,
  Chips,
  FALLBACK_KINDS,
  FField,
  KIND,
  Kind,
  PALETTE,
  Phase,
  Rule,
  Rules,
  STEP_KINDS,
  Slot,
  Step,
  VarGroup,
  VarInput,
  WEdge,
  WNode,
  branchLabel,
} from './flowShared'
import StepDocs from '@/components/portal/StepDocs'

export function AddDrawer({
  kind: initial,
  slot,
  phases,
  busy,
  onClose,
  onAdd,
}: {
  kind: Kind
  slot: Slot
  phases: Phase[]
  busy: boolean
  onClose: () => void
  onAdd: (k: Kind, name: string, phase: string) => void
}) {
  const [kind, setKind] = useState<Kind>(initial)
  const [name, setName] = useState('')
  const [phase, setPhase] = useState(phases[phases.length - 1]?.id || '')
  const needsName = STEP_KINDS.includes(kind)
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={
        slot.after ? (slot.branch ? `ON THE ${slot.branch} PATH` : 'CONNECTED AFTER THE BOX YOU CHOSE') : 'NEW BOX'
      }
      title="ADD A BOX"
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={busy || (needsName && !name.trim())} onClick={() => onAdd(kind, name, phase)}>
            {busy ? 'ADDING…' : 'ADD'}
          </Btn>
        </>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        {[...PALETTE, ...AI_PALETTE].map(k => {
          const on = kind === k
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => setKind(k)}
              title={KIND[k].hint}
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                textAlign: 'left',
                cursor: 'pointer',
                padding: '8px 10px',
                borderRadius: 8,
                border: `1px solid ${on ? KIND[k].color : C.border}`,
                background: on ? `${KIND[k].color}16` : 'transparent',
              }}
            >
              <span
                aria-hidden
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  background: `${KIND[k].color}22`,
                  color: KIND[k].color,
                  fontSize: 13,
                }}
              >
                {KIND[k].icon}
              </span>
              <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em', color: on ? C.text : C.sec }}>
                {KIND[k].label}
              </span>
            </button>
          )
        })}
      </div>
      <div style={{ fontSize: 13, color: C.muted }}>{KIND[kind].hint}</div>
      <Field
        label={
          kind === 'DECISION'
            ? 'QUESTION'
            : kind === 'APPROVAL'
              ? 'WHAT IS BEING APPROVED'
              : needsName
                ? 'STEP NAME'
                : 'LABEL'
        }
        required={needsName}
      >
        <Input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && (!needsName || name.trim())) onAdd(kind, name, phase)
          }}
          placeholder={
            kind === 'DECISION'
              ? 'e.g. Are the documents complete?'
              : kind === 'APPROVAL'
                ? 'e.g. Approve release of payment'
                : kind === 'TASK'
                  ? 'e.g. Book the freight'
                  : kind === 'WAIT'
                    ? 'e.g. Wait 3 days'
                    : kind === 'EMAIL'
                      ? 'e.g. Send arrival notice'
                      : kind === 'WEBHOOK'
                        ? 'e.g. Update the ERP'
                        : ''
          }
        />
      </Field>
      {needsName && phases.length > 0 && (
        <Field label="PHASE">
          <Select value={phase} onChange={setPhase} options={phases.map(p => ({ value: p.id, label: p.name }))} />
        </Field>
      )}
      {slot.before && BRANCHING.includes(kind) && (
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
          WHAT CAME NEXT MOVES TO ITS YES PATH; DRAW THE NO ARROW AFTERWARDS.
        </div>
      )}
    </Drawer>
  )
}

export function NodeDrawer({
  n,
  step,
  phases,
  steps,
  fields,
  depts,
  fns,
  incoming,
  vars,
  readOnly,
  beforeSave,
  onClose,
  onForm,
  onSaved,
  onDelete,
  templates = [],
  knowledge = [],
}: {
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
}) {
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
    supabase
      .from('system_tools')
      .select('code,name,status')
      .order('sort')
      .order('name')
      .then(({ data }) =>
        setToolOpts(
          (data || []).map((t: any) => ({
            value: t.code,
            label: t.status === 'ACTIVE' ? t.name : `${t.name} (${t.status === 'OFF' ? 'off' : 'coming soon'})`,
          })),
        ),
      )
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [cfg, setCfg] = useState<any>({
    ...(n.config || {}),
    headers:
      typeof n.config?.headers === 'object' && n.config?.headers
        ? JSON.stringify(n.config.headers)
        : n.config?.headers || '',
  })
  const set = (p: any) => setCfg((x: any) => ({ ...x, ...p }))
  const k = KIND[n.kind]
  const isStep = STEP_KINDS.includes(n.kind)
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const str = (v: any) => (Array.isArray(v) ? v.join(', ') : v || '') as string

  async function save() {
    const conf = { ...cfg }
    if (n.kind === 'DECISION') conf.question = s.name.trim()
    if (n.kind === 'EMAIL')
      conf.to = (typeof conf.to === 'string' ? conf.to.split(',') : conf.to || [])
        .map((x: string) => x.trim())
        .filter(Boolean)
    if (n.kind === 'WEBHOOK') {
      try {
        conf.headers = String(conf.headers || '').trim() ? JSON.parse(conf.headers) : {}
      } catch {
        flash('Headers must be valid JSON, e.g. {"Authorization":"Bearer …"}', false)
        return
      }
    } else delete conf.headers
    if (n.kind === 'START' && typeof conf.sample === 'string') {
      try {
        conf.sample = conf.sample.trim() ? JSON.parse(conf.sample) : undefined
      } catch {
        flash('Sample data must be valid JSON', false)
        return
      }
    }
    if (n.kind === 'CONDITION') conf.rules = (conf.rules || []).filter((r: Rule) => r.step_id && r.field_key)
    if (conf.out_key !== undefined)
      conf.out_key =
        String(conf.out_key || '')
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '') || 'result'
    if (n.kind === 'AI_ROUTER')
      conf.categories = (conf.categories || [])
        .filter((c: any) => String(c.name || '').trim())
        .map((c: any) => ({ ...c, name: String(c.name).trim() }))
    if (n.kind === 'AI_EXTRACT')
      conf.fields = (conf.fields || [])
        .filter((f: any) => String(f.key || '').trim())
        .map((f: any) => ({
          ...f,
          key: String(f.key)
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_'),
        }))
    if (n.kind === 'AI_GUARD' && typeof conf.checks?.words === 'string')
      conf.checks = {
        ...conf.checks,
        words: conf.checks.words
          .split(',')
          .map((w: string) => w.trim())
          .filter(Boolean),
      }
    setBusy(true)
    await beforeSave()
    let error: any = null
    if (isStep && step) {
      ;({ error } = await supabase
        .from('steps')
        .update({
          name: s.name.trim(),
          description: s.description.trim() || null,
          phase_id: s.phase_id || step.phase_id,
          sla_hours: s.sla ? Number(s.sla) : null,
          is_optional: s.optional,
          is_external: s.external,
          dependency_mode: s.mode,
          tool_type: s.tool || null,
        })
        .eq('id', step.id))
    }
    if (!error)
      ({ error } = await supabase
        .from('workflow_nodes')
        .update({ label: isStep ? null : label.trim() || null, config: conf })
        .eq('id', n.id))
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    onSaved()
  }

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

        {n.kind === 'START' && (
          <>
            <Field label="START THE WORKFLOW WHEN">
              <Select
                value={cfg.trigger || 'FORM'}
                onChange={v =>
                  set({
                    trigger: v,
                    token: v === 'WEBHOOK' ? cfg.token || crypto.randomUUID().replace(/-/g, '') : cfg.token,
                  })
                }
                options={[
                  { value: 'FORM', label: 'Someone submits the New Shipment form' },
                  { value: 'MANUAL', label: 'Someone presses "Start a run"' },
                  { value: 'SCHEDULE', label: 'A time on the clock (schedule)' },
                  { value: 'WEBHOOK', label: 'A message arrives from another app (web link)' },
                ]}
              />
            </Field>
            {cfg.trigger === 'SCHEDULE' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label="EVERY">
                  <Select
                    value={cfg.schedule?.every || ''}
                    placeholder="Choose…"
                    onChange={v => set({ schedule: { ...(cfg.schedule || {}), every: v } })}
                    options={[
                      { value: 'hour', label: 'Hour' },
                      { value: 'day', label: 'Day' },
                      { value: 'week', label: 'Week' },
                      { value: 'month', label: 'Month' },
                    ]}
                  />
                </Field>
                {cfg.schedule?.every && cfg.schedule.every !== 'hour' && (
                  <Field label="AT (CAIRO TIME)">
                    <Input
                      type="time"
                      value={cfg.schedule?.at || '08:00'}
                      onChange={e => set({ schedule: { ...cfg.schedule, at: e.target.value } })}
                    />
                  </Field>
                )}
                {cfg.schedule?.every === 'week' && (
                  <Field label="ON">
                    <Select
                      value={String(cfg.schedule?.weekday ?? 0)}
                      onChange={v => set({ schedule: { ...cfg.schedule, weekday: Number(v) } })}
                      options={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
                        (d, i) => ({ value: String(i), label: d }),
                      )}
                    />
                  </Field>
                )}
                {cfg.schedule?.every === 'month' && (
                  <Field label="DAY OF MONTH (1-28)">
                    <Input
                      type="number"
                      min={1}
                      max={28}
                      value={cfg.schedule?.monthday || 1}
                      onChange={e => set({ schedule: { ...cfg.schedule, monthday: Number(e.target.value) } })}
                    />
                  </Field>
                )}
              </div>
            )}
            {cfg.trigger === 'WEBHOOK' && (
              <div style={{ fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
                Another app sends a POST with JSON to:
                <br />
                <code style={{ wordBreak: 'break-all', color: C.text }}>
                  {origin}/api/flow/trigger/{cfg.token}
                </code>
                <br />
                Send an <code>Idempotency-Key</code> header (or an <code>id</code> field): the same key never starts a
                second run. JSON fields become <code>{'{{trigger.field}}'}</code> placeholders, and a{' '}
                <code>reference</code> field names the shipment.
              </div>
            )}
            <Field label="EXAMPLE OF THE STARTING DATA (JSON, OPTIONAL)">
              <textarea
                rows={4}
                value={
                  typeof cfg.sample === 'string' ? cfg.sample : cfg.sample ? JSON.stringify(cfg.sample, null, 2) : ''
                }
                onChange={e => set({ sample: e.target.value })}
                placeholder={'{"reference":"PO-1001","supplier":"Acme","amount":1250}'}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  background: 'transparent',
                  color: C.text,
                  border: `1px solid ${C.border}`,
                  borderRadius: 6,
                  padding: 8,
                  fontFamily: mono,
                  fontSize: 13,
                }}
              />
            </Field>
            <div style={{ fontSize: 13, color: C.faint }}>
              The example fills the data menu in later boxes ({'{{trigger.…}}'}) and is used by test runs. Trigger
              changes take effect after you publish.
            </div>
          </>
        )}

        {isStep && step && (
          <>
            <Field
              label={
                n.kind === 'DECISION'
                  ? 'QUESTION (ANSWERED YES OR NO)'
                  : n.kind === 'APPROVAL'
                    ? 'WHAT IS BEING APPROVED'
                    : 'STEP NAME'
              }
              required
            >
              <Input value={s.name} onChange={e => setS({ ...s, name: e.target.value })} />
            </Field>
            <Field label="INSTRUCTIONS">
              <Input
                value={s.description}
                onChange={e => setS({ ...s, description: e.target.value })}
                placeholder="What the person should do"
              />
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10 }}>
              <Field label="PHASE">
                <Select
                  value={s.phase_id}
                  onChange={v => setS({ ...s, phase_id: v })}
                  options={phases.map(p => ({ value: p.id, label: p.name }))}
                />
              </Field>
              <Field label="SLA (HOURS)">
                <Input type="number" min={0} value={s.sla} onChange={e => setS({ ...s, sla: e.target.value })} />
              </Field>
            </div>
            <Field label="TOOL USED IN THIS STEP">
              <Select
                value={s.tool}
                placeholder="No tool"
                onChange={v => setS({ ...s, tool: v })}
                options={[
                  ...toolOpts,
                  ...(s.tool && !toolOpts.some(o => o.value === s.tool)
                    ? [{ value: s.tool, label: `${s.tool} (not in the tools list)` }]
                    : []),
                ]}
              />
            </Field>
            <StepDocs nodeId={n.id} value={cfg.documents || []} set={v => set({ documents: v })} readOnly={readOnly} />
            {n.kind === 'APPROVAL' && (
              <>
                <Field label="WHO APPROVES">
                  <Select
                    value={cfg.approver || 'MANAGER'}
                    onChange={v => set({ approver: v })}
                    options={[
                      { value: 'MANAGER', label: 'The manager of the person who started the shipment' },
                      { value: 'ASSIGNMENTS', label: 'The departments set in Assignments' },
                    ]}
                  />
                </Field>
                <Field label="MESSAGE TO THE APPROVER">
                  <VarInput
                    groups={vars}
                    value={cfg.message || ''}
                    onChange={v => set({ message: v })}
                    placeholder="e.g. Please approve release of {{shipment.reference}}"
                  />
                </Field>
              </>
            )}
            {n.kind === 'TASK' && (
              <div style={{ display: 'flex', gap: 16, fontSize: 13, color: C.sec }}>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={s.optional}
                    onChange={e => setS({ ...s, optional: e.target.checked })}
                  />
                  Optional
                </label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={s.external}
                    onChange={e => setS({ ...s, external: e.target.checked })}
                  />
                  Done by an external party
                </label>
              </div>
            )}
            {incoming > 1 && (
              <Field label={`${incoming} ARROWS LEAD HERE · START WHEN`}>
                <Select
                  value={s.mode}
                  onChange={v => setS({ ...s, mode: v as any })}
                  options={[
                    { value: 'ALL', label: 'Every path that runs has finished (wait for all)' },
                    { value: 'ANY', label: 'The first path finishes' },
                  ]}
                />
              </Field>
            )}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              {!readOnly && (
                <Btn small variant="ghost" color={C.purple} onClick={() => onForm(step)}>
                  BUILD FORM ({fields.filter(f => f.step_id === step.id).length} FIELDS)
                </Btn>
              )}
              {n.kind !== 'APPROVAL' && (
                <span style={{ fontSize: 13, color: C.faint }}>Who does it is set in Assignments.</span>
              )}
            </div>
          </>
        )}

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

        {n.kind === 'WAIT' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="WAIT FOR" required>
              <Input
                type="number"
                min={1}
                value={cfg.amount ?? 1}
                onChange={e => set({ amount: Number(e.target.value) })}
              />
            </Field>
            <Field label="UNIT">
              <Select
                value={cfg.unit || 'days'}
                onChange={v => set({ unit: v })}
                options={[
                  { value: 'minutes', label: 'Minutes' },
                  { value: 'hours', label: 'Hours' },
                  { value: 'days', label: 'Days' },
                ]}
              />
            </Field>
          </div>
        )}

        {n.kind === 'EMAIL' && (
          <>
            <Field label="TO (EMAIL ADDRESSES, COMMA-SEPARATED)">
              <VarInput
                groups={vars}
                value={str(cfg.to)}
                onChange={v => set({ to: v })}
                placeholder="e.g. ops@company.com, {{trigger.email}}"
              />
            </Field>
            <Field label="AND EVERYONE IN THESE DEPARTMENTS">
              <Chips items={depts} value={cfg.department_ids || []} set={v => set({ department_ids: v })} />
            </Field>
            <Field label="AND EVERYONE WITH THESE FUNCTIONS">
              <Chips items={fns} value={cfg.function_ids || []} set={v => set({ function_ids: v })} />
            </Field>
            <Field label="SUBJECT">
              <VarInput
                groups={vars}
                value={cfg.subject || ''}
                onChange={v => set({ subject: v })}
                placeholder="e.g. Shipment {{shipment.reference}} has arrived"
              />
            </Field>
            <Field label="MESSAGE">
              <VarInput
                area
                rows={6}
                groups={vars}
                value={cfg.body || ''}
                onChange={v => set({ body: v })}
                placeholder={'Hi,\n\nShipment {{shipment.reference}} for {{company}} has arrived.\n\nRegards'}
              />
            </Field>
            <div style={{ fontSize: 13, color: C.amber }}>
              Until a mail service is connected, the email is delivered as an in-app notification and the workflow
              carries on.
            </div>
          </>
        )}

        {n.kind === 'WEBHOOK' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 10 }}>
              <Field label="METHOD">
                <Select
                  value={cfg.method || 'POST'}
                  onChange={v => set({ method: v })}
                  options={[
                    { value: 'POST', label: 'POST' },
                    { value: 'GET', label: 'GET' },
                  ]}
                />
              </Field>
              <Field label="WEB ADDRESS" required>
                <VarInput
                  code
                  groups={vars}
                  value={cfg.url || ''}
                  onChange={v => set({ url: v })}
                  placeholder="https://hooks.zapier.com/…"
                />
              </Field>
            </div>
            <Field label="HEADERS (JSON)">
              <VarInput
                code
                groups={vars}
                value={cfg.headers || ''}
                onChange={v => set({ headers: v })}
                placeholder='{"Authorization":"Bearer …"}'
              />
            </Field>
            {(cfg.method || 'POST') === 'POST' && (
              <Field label="BODY (JSON, OPTIONAL)">
                <VarInput
                  area
                  code
                  rows={5}
                  groups={vars}
                  value={cfg.body || ''}
                  onChange={v => set({ body: v })}
                  placeholder={'{"shipment":"{{shipment.reference}}","status":"arrived"}'}
                />
              </Field>
            )}
            <Field label="IF IT FAILS, TRY AGAIN">
              <Select
                value={String(cfg.retries ?? 3)}
                onChange={v => set({ retries: Number(v) })}
                options={[0, 1, 2, 3, 5].map(x => ({
                  value: String(x),
                  label: x ? `${x} more time${x > 1 ? 's' : ''} (waits 20s, 40s, 80s…)` : 'Do not retry',
                }))}
              />
            </Field>
            <div style={{ fontSize: 13, color: C.faint }}>
              An empty body sends the shipment reference, id and trigger data. A 2xx answer continues the flow; after
              the last retry the run stops as FAILED and a manager can retry or skip it from the shipment page.
            </div>
          </>
        )}

        {n.kind === 'NOTIFY' && (
          <>
            <Field label="MESSAGE">
              <VarInput
                groups={vars}
                value={cfg.message || ''}
                onChange={v => set({ message: v })}
                placeholder="e.g. Goods for {{shipment.reference}} arrived"
              />
            </Field>
            <Field label="DEPARTMENTS">
              <Chips items={depts} value={cfg.department_ids || []} set={v => set({ department_ids: v })} />
            </Field>
            <Field label="FUNCTIONS">
              <Chips items={fns} value={cfg.function_ids || []} set={v => set({ function_ids: v })} />
            </Field>
          </>
        )}

        {n.kind === 'AI_AGENT' && (
          <>
            <Field label="GOAL (PLAIN WORDS)" required>
              <VarInput
                area
                rows={4}
                groups={vars}
                value={cfg.goal || ''}
                onChange={v => set({ goal: v })}
                placeholder={
                  'e.g. Check the status of shipment {{trigger.reference}} and write the customer a short update.'
                }
              />
            </Field>
            <AgentTools tools={cfg.tools || []} set={v => set({ tools: v })} depts={depts} />
            <Field label="COMPANY DOCUMENTS IT MAY USE">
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
        )}

        {n.kind === 'AI_ROUTER' && (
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
              After saving, click each arrow label coming out of this box and choose its category. Add a FALLBACK arrow
              for unsure cases.
            </div>
            <Limits cfg={cfg} set={set} />
          </>
        )}

        {n.kind === 'AI_EXTRACT' && (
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
        )}

        {n.kind === 'AI_WRITE' && (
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
                placeholder={
                  'e.g. Summarise the customer email {{trigger.body}} in three lines for the operations team.'
                }
              />
            </Field>
            <OutKey cfg={cfg} set={set} hint="text" />
          </>
        )}

        {n.kind === 'AI_GUARD' && (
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
              <input
                type="checkbox"
                checked={cfg.ai_check !== false}
                onChange={e => set({ ai_check: e.target.checked })}
              />
              Also ask the AI (needed for facts, tone and your own rule)
            </label>
            <OutKey cfg={cfg} set={set} hint="safe" />
          </>
        )}

        {n.kind === 'SUBFLOW' && (
          <>
            <Field label="WORKFLOW TO RUN" required>
              <Select
                value={cfg.template_id || ''}
                placeholder="Choose a workflow…"
                onChange={v => set({ template_id: v })}
                options={templates.map(t => ({ value: t.id, label: t.name }))}
              />
            </Field>
            <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6 }}>
              The other workflow starts with this run's starting data and results, and this box waits until it finishes.
              Its form answers come back as {'{{vars.' + (cfg.out_key || 'result') + '.<field>}}'}. Real runs use its
              published version; test runs use its draft.
            </div>
            <OutKey cfg={cfg} set={set} hint="field" />
          </>
        )}
      </fieldset>
    </Drawer>
  )
}

export function EdgeDrawer({
  e,
  from,
  to,
  title,
  steps,
  fields,
  readOnly,
  onClose,
  onSave,
  onBranch,
  onDelete,
}: {
  e: WEdge
  from?: WNode
  to?: WNode
  title: (n?: WNode | null) => string
  steps: Step[]
  fields: FField[]
  readOnly: boolean
  onClose: () => void
  onSave: (cfg: any) => void
  onBranch: (b: 'YES' | 'NO') => void
  onDelete: () => void
}) {
  const branching = !!from && BRANCHING.includes(from.kind)
  const isRouter = from?.kind === 'AI_ROUTER',
    canFallback = !!from && FALLBACK_KINDS.includes(from.kind)
  const [mode, setMode] = useState<'ALWAYS' | 'RULE' | 'ELSE' | 'FALLBACK' | 'CATEGORY'>(
    e.config?.fallback
      ? 'FALLBACK'
      : e.config?.category
        ? 'CATEGORY'
        : e.config?.is_else
          ? 'ELSE'
          : (e.config?.rules || []).length
            ? 'RULE'
            : isRouter
              ? 'CATEGORY'
              : 'ALWAYS',
  )
  const [cat, setCat] = useState<string>(e.config?.category || from?.config?.categories?.[0]?.name || '')
  const [rules, setRules] = useState<Rule[]>(e.config?.rules || [])
  const [match, setMatch] = useState<string>(e.config?.match || 'ALL')
  const [branch, setBranch] = useState<'YES' | 'NO'>(e.branch || 'YES')
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={readOnly ? 'ARROW · VIEW ONLY' : 'ARROW'}
      title={`${title(from)} → ${title(to)}`.toUpperCase()}
      width={520}
      footer={
        <>
          {!readOnly && (
            <Btn variant="ghost" color={C.red} onClick={onDelete}>
              DELETE ARROW
            </Btn>
          )}
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            {readOnly ? 'CLOSE' : 'CANCEL'}
          </Btn>
          {!readOnly && (
            <Btn
              onClick={() =>
                branching
                  ? onBranch(branch)
                  : onSave(
                      mode === 'ALWAYS'
                        ? {}
                        : mode === 'ELSE'
                          ? { is_else: true }
                          : mode === 'FALLBACK'
                            ? { fallback: true }
                            : mode === 'CATEGORY'
                              ? { category: cat }
                              : { match, rules: rules.filter(r => r.step_id && r.field_key) },
                    )
              }
            >
              SAVE
            </Btn>
          )}
        </>
      }
    >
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
        {branching ? (
          <>
            <Field label="THIS ARROW IS THE PATH FOR">
              <Select
                value={branch}
                onChange={v => setBranch(v as any)}
                options={[
                  { value: 'YES', label: branchLabel(from, 'YES') },
                  { value: 'NO', label: branchLabel(from, 'NO') },
                ]}
              />
            </Field>
            <div style={{ fontSize: 13, color: C.muted }}>
              {from?.kind === 'CONDITION'
                ? 'The If / Else box decides which path runs; edit its rules on the box itself.'
                : 'The person’s answer decides which path runs.'}
            </div>
          </>
        ) : (
          <>
            <Field label="FOLLOW THIS ARROW">
              <Select
                value={mode}
                onChange={v => setMode(v as any)}
                options={[
                  ...(isRouter
                    ? [{ value: 'CATEGORY', label: 'When the AI chooses a category' }]
                    : [
                        { value: 'ALWAYS', label: 'Always (several plain arrows run side by side)' },
                        { value: 'RULE', label: 'Only if rules match (If)' },
                      ]),
                  {
                    value: 'ELSE',
                    label: isRouter
                      ? 'Any other category (Else)'
                      : 'Otherwise: when no rule on the other arrows matched (Else)',
                  },
                  ...(canFallback
                    ? [
                        {
                          value: 'FALLBACK',
                          label:
                            from?.kind === 'SUBFLOW'
                              ? 'Fallback: when the other workflow fails'
                              : 'Fallback: when the AI is unsure, fails or hits a limit',
                        },
                      ]
                    : []),
                ]}
              />
            </Field>
            {mode === 'CATEGORY' && (
              <Field label="CATEGORY">
                <Select
                  value={cat}
                  placeholder="Choose…"
                  onChange={setCat}
                  options={(from?.config?.categories || []).map((c: any) => ({ value: c.name, label: c.name }))}
                />
              </Field>
            )}
            {mode === 'RULE' && (
              <Rules
                readOnly={readOnly}
                rules={rules}
                setRules={setRules}
                match={match}
                setMatch={setMatch}
                steps={steps}
                fields={fields}
                yesText="FOLLOW WHEN"
              />
            )}
            <div style={{ fontSize: 13, color: C.faint, lineHeight: 1.6 }}>
              Example: from "Receive invoice", one arrow <b>if amount is more than 500</b> goes to "Manager approval",
              another arrow set to <b>Else</b> goes to "Pay invoice".
            </div>
          </>
        )}
      </fieldset>
    </Drawer>
  )
}

function OutKey({ cfg, set, hint }: { cfg: any; set: (p: any) => void; hint: string }) {
  return (
    <Field label="NAME FOR THE RESULT">
      <Input value={cfg.out_key || ''} onChange={e => set({ out_key: e.target.value })} placeholder="e.g. invoice" />
      <div style={{ fontSize: 13, color: C.faint, marginTop: 4 }}>
        Later boxes use it as <code>{`{{vars.${cfg.out_key || 'result'}.${hint}}}`}</code>, and arrow rules can test it.
      </div>
    </Field>
  )
}

function Limits({ cfg, set, agent }: { cfg: any; set: (p: any) => void; agent?: boolean }) {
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

function ListEditor({
  label,
  items,
  set,
  blank,
  cols,
}: {
  label: string
  items: any[]
  set: (v: any[]) => void
  blank: any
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
  { value: 'knowledge', label: 'Search company documents' },
  { value: 'email', label: 'Send an email' },
  { value: 'notify', label: 'Message a team (in-app)' },
  { value: 'webhook', label: 'Call another app (web address)' },
]
function AgentTools({
  tools,
  set,
  depts,
}: {
  tools: any[]
  set: (v: any[]) => void
  depts: { id: string; name: string }[]
}) {
  const upd = (i: number, p: any) => set(tools.map((x, j) => (j === i ? { ...x, ...p } : x)))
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
                <Select value={t.type || 'lookup'} onChange={v => upd(i, { type: v })} options={TOOL_TYPES} />
              </div>
              <label
                style={{
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  fontSize: 13,
                  color: t.approval ? C.amber : C.sec,
                  whiteSpace: 'nowrap',
                }}
              >
                <input type="checkbox" checked={!!t.approval} onChange={e => upd(i, { approval: e.target.checked })} />
                Ask a person first
              </label>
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
          Tick “Ask a person first” on risky tools (refunds, emails to customers): the run pauses and a logistics
          manager allows or refuses that exact action.
        </div>
      </div>
    </Field>
  )
}
