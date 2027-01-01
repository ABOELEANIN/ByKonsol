'use client'

import { AppIcon } from '@/shared/ui/PageIcon'
import { WORKFLOW_ICONS } from '@/shared/ui/toolIcons'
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
import { arrowToSave, followOf, type Follow } from '../lib/arrowRules'
import { useState } from 'react'
import { Drawer, Btn, C, mono, Field, Input, Select } from '@/shared/ui/kit'
export { NodeDrawer } from './NodeDrawer'

const ASKS: Partial<Record<Kind, string>> = { DECISION: 'QUESTION', APPROVAL: 'WHAT IS BEING APPROVED' }
const EXAMPLES: Partial<Record<Kind, string>> = {
  DECISION: 'e.g. Are the documents complete?',
  APPROVAL: 'e.g. Approve release of payment',
  TASK: 'e.g. Book the freight',
  WAIT: 'e.g. Wait 3 days',
  EMAIL: 'e.g. Send arrival notice',
  WEBHOOK: 'e.g. Update the ERP',
}
const askFor = (kind: Kind) => ASKS[kind] ?? (STEP_KINDS.includes(kind) ? 'STEP NAME' : 'LABEL')
/** Where the new box comes */
const placeOf = ({ after, branch }: Slot) => {
  if (!after) return 'NEW BOX'
  return branch ? `ON THE ${branch} PATH` : 'CONNECTED AFTER THE BOX YOU CHOSE'
}

const Boxes = ({ chosen, choose }: { chosen: Kind; choose: (k: Kind) => void }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
    {[...PALETTE, ...AI_PALETTE].map(k => {
      const on = chosen === k
      return (
        <button
          key={k}
          type="button"
          aria-pressed={on}
          onClick={() => choose(k)}
          title={KIND[k].hint}
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            textAlign: 'start',
            cursor: 'pointer',
            padding: '8px 10px',
            borderRadius: 8,
            border: `1px solid ${on ? KIND[k].color : C.border}`,
            background: on ? `${KIND[k].color}16` : 'transparent',
          }}
        >
          <AppIcon name={WORKFLOW_ICONS[k]} size={28} />
          <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em', color: on ? C.text : C.sec }}>
            {KIND[k].label}
          </span>
        </button>
      )
    })}
  </div>
)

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
  const [phase, setPhase] = useState(phases.at(-1)?.id || '')
  const needsName = STEP_KINDS.includes(kind)
  const ready = !busy && (!needsName || !!name.trim())
  const add = () => onAdd(kind, name, phase)
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={placeOf(slot)}
      title="ADD A BOX"
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={!ready} onClick={add}>
            {busy ? 'ADDING…' : 'ADD'}
          </Btn>
        </>
      }
    >
      <Boxes chosen={kind} choose={setKind} />
      <div style={{ fontSize: 13, color: C.muted }}>{KIND[kind].hint}</div>
      <Field label={askFor(kind)} required={needsName}>
        <Input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && ready) add()
          }}
          placeholder={EXAMPLES[kind]}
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

/** The two arrows of a question: which answer this one stands for */
const PathOf = ({ from, branch, set }: { from: WNode; branch: Branch; set: (b: Branch) => void }) => (
  <>
    <Field label="THIS ARROW IS THE PATH FOR">
      <Select
        value={branch}
        onChange={v => set(v as Branch)}
        options={[
          { value: 'YES', label: branchLabel(from, 'YES') },
          { value: 'NO', label: branchLabel(from, 'NO') },
        ]}
      />
    </Field>
    <div style={{ fontSize: 13, color: C.muted }}>
      {from.kind === 'CONDITION'
        ? 'The If / Else box decides which path runs; edit its rules on the box itself.'
        : 'The person’s answer decides which path runs.'}
    </div>
  </>
)
type Branch = 'YES' | 'NO'

const isRouter = (from?: WNode) => from?.kind === 'AI_ROUTER'
/** When an arrow can be followed, by the box it starts from */
function waysFrom(from?: WNode) {
  const ways = isRouter(from)
    ? [
        { value: 'CATEGORY', label: 'When the AI chooses a category' },
        { value: 'ELSE', label: 'Any other category (Else)' },
      ]
    : [
        { value: 'ALWAYS', label: 'Always (several plain arrows run side by side)' },
        { value: 'RULE', label: 'Only if rules match (If)' },
        { value: 'ELSE', label: 'Otherwise: when no rule on the other arrows matched (Else)' },
      ]
  if (!from || !FALLBACK_KINDS.includes(from.kind)) return ways
  const failed =
    from.kind === 'SUBFLOW'
      ? 'Fallback: when the other workflow fails'
      : 'Fallback: when the AI is unsure, fails or hits a limit'
  return [...ways, { value: 'FALLBACK', label: failed }]
}

/** What is chosen for one arrow until it is saved */
function useArrow(e: WEdge, from?: WNode) {
  const saved: EdgeConfig = e.config ?? {}
  const categories = from?.config?.categories ?? []
  const [mode, setMode] = useState(() => followOf(e.config, isRouter(from)))
  const [cat, setCat] = useState<string>(saved.category || categories[0]?.name || '')
  const [rules, setRules] = useState<Rule[]>(saved.rules || [])
  const [match, setMatch] = useState<string>(saved.match || 'ALL')
  const cfg = arrowToSave(mode, cat, match, rules)
  return { categories, mode, setMode, cat, setCat, rules, setRules, match, setMatch, cfg }
}

type Lists = { steps: Step[]; fields: FField[]; readOnly: boolean }
const Following = ({ a, from, ...lists }: Lists & { a: ReturnType<typeof useArrow>; from?: WNode }) => (
  <>
    <Field label="FOLLOW THIS ARROW">
      <Select value={a.mode} onChange={v => a.setMode(v as Follow)} options={waysFrom(from)} />
    </Field>
    {a.mode === 'CATEGORY' && (
      <Field label="CATEGORY">
        <Select
          value={a.cat}
          placeholder="Choose…"
          onChange={a.setCat}
          options={a.categories.map(c => ({ value: c.name, label: c.name }))}
        />
      </Field>
    )}
    {a.mode === 'RULE' && (
      <Rules
        {...lists}
        rules={a.rules}
        setRules={a.setRules}
        match={a.match}
        setMatch={a.setMatch}
        yesText="FOLLOW WHEN"
      />
    )}
    <div style={{ fontSize: 13, color: C.faint, lineHeight: 1.6 }}>
      Example: from "Receive invoice", one arrow <b>if amount is more than 500</b> goes to "Manager approval", another
      arrow set to <b>Else</b> goes to "Pay invoice".
    </div>
  </>
)

/** The buttons below the window of an arrow; who can only look at it gets CLOSE */
const ArrowButtons = (p: { readOnly: boolean; onClose: () => void; onDelete: () => void; save?: () => void }) => {
  if (p.readOnly)
    return (
      <>
        <span style={{ flex: 1 }} />
        <Btn variant="ghost" color={C.muted} onClick={p.onClose}>
          CLOSE
        </Btn>
      </>
    )
  return (
    <>
      <Btn variant="ghost" color={C.red} onClick={p.onDelete}>
        DELETE ARROW
      </Btn>
      <span style={{ flex: 1 }} />
      <Btn variant="ghost" color={C.muted} onClick={p.onClose}>
        CANCEL
      </Btn>
      <Btn disabled={!p.save} onClick={p.save}>
        SAVE
      </Btn>
    </>
  )
}

export function EdgeDrawer({
  e,
  from,
  to,
  title,
  onClose,
  onSave,
  onBranch,
  onDelete,
  ...lists
}: Lists & {
  e: WEdge
  from?: WNode
  to?: WNode
  title: (n?: WNode | null) => string
  onClose: () => void
  onSave: (cfg: EdgeConfig) => void
  onBranch: (b: Branch) => void
  onDelete: () => void
}) {
  const { readOnly } = lists
  const asked = from && BRANCHING.includes(from.kind) ? from : null
  const a = useArrow(e, from)
  const [branch, setBranch] = useState<Branch>(e.branch || 'YES')
  const { cfg } = a
  const saveRule = cfg ? () => onSave(cfg) : undefined
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={readOnly ? 'ARROW · VIEW ONLY' : 'ARROW'}
      title={`${title(from)} → ${title(to)}`.toUpperCase()}
      width={520}
      footer={<ArrowButtons {...{ readOnly, onClose, onDelete }} save={asked ? () => onBranch(branch) : saveRule} />}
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
        {asked ? <PathOf from={asked} branch={branch} set={setBranch} /> : <Following a={a} from={from} {...lists} />}
      </fieldset>
    </Drawer>
  )
}
