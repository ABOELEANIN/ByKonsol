'use client'

import {
  Kind,
  Slot,
  Phase,
  STEP_KINDS,
  PALETTE,
  AI_PALETTE,
  KIND,
  BRANCHING,
  WEdge,
  WNode,
  Step,
  FField,
  FALLBACK_KINDS,
  Rule,
  branchLabel,
  Rules,
  type EdgeConfig,
} from './flowShared'
import { useState } from 'react'
import { Drawer, Btn, C, mono, Field, Input, Select } from '@/shared/ui/kit'
export { NodeDrawer } from './NodeDrawer'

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
  onSave: (cfg: EdgeConfig) => void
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
                onChange={v => setBranch(v as 'YES' | 'NO')}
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
                onChange={v => setMode(v as typeof mode)}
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
                  options={(from?.config?.categories || []).map(c => ({ value: c.name, label: c.name }))}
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
