'use client'
// The first part of the tool drawer: name, code, kind, looks, address, and where the tool is shown.
import { C, Field, Input, Select } from '@/shared/ui/kit'
import { MODULES, TOOL_KINDS, TOOL_STATUS, toCode, type SystemTool } from '@/lib/tools'
import type { ToolDraftState } from './useToolDraft'

type Props = { m: ToolDraftState }

export function ToolNames({ m, steps }: Props & { steps: number }) {
  const { t, set, isNew } = m
  return (
    <>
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
      {m.codeChanged && steps ? (
        <div style={{ fontSize: 12, color: C.amber }}>
          The {steps} step(s) using this tool move to the new code automatically.
        </div>
      ) : null}
      <Field label="WHAT IT DOES">
        <Input value={t.description || ''} onChange={e => set({ description: e.target.value })} />
      </Field>
    </>
  )
}

export function ToolLooks({ m: { t, set } }: Props) {
  return (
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
          value={t.color || '#129AF1'}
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
  )
}

/** What the chosen kind means, and the address that two of the kinds need. */
export function ToolAddress({ m: { t, set } }: Props) {
  return (
    <>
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
    </>
  )
}

export function ToolPlaces({ m: { t, set } }: Props) {
  const modules = t.modules || []
  return (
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
              checked={modules.includes(m)}
              onChange={e => set({ modules: e.target.checked ? [...modules, m] : modules.filter(x => x !== m) })}
            />
            {m}
          </label>
        ))}
        <span style={{ color: C.faint }}>(none ticked = all)</span>
      </div>
    </Field>
  )
}
