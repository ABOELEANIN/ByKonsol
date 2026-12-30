import type { CSSProperties } from 'react'
import { Badge, C, Field, Input, Select } from '@/shared/ui/kit'
import { grid } from '@/shared/ui/register'
import { momentText } from '@/shared/lib/when'
import { choices, type Filter, type Test } from '../lib/evidence'

const COLOR: Record<string, string> = {
  ...{ 'VERIFIED PASS': C.green, 'VERIFIED FAIL': C.red, BLOCKED: C.orange, 'NOT RUN': C.muted },
  ...{ DONE: C.green, RUNNING: C.blue, QUEUED: C.amber, STOPPED: C.orange, ACCEPTED: C.green, REJECTED: C.red },
  ...{ OPEN: C.red, RETESTED: C.amber, CLOSED: C.green },
}
export const State = ({ children }: { children: string }) => <Badge color={COLOR[children]}>{children}</Badge>

/** 2026-12-26 14:01 in the time of the reader */
export const moment = (at: string | null) =>
  at ? momentText(at, 'sv-SE', { dateStyle: 'short', timeStyle: 'short' }) : '—'

export const pad: CSSProperties = { padding: '12px 16px' }
const STATES = ['VERIFIED PASS', 'VERIFIED FAIL', 'BLOCKED', 'NOT RUN']
const same = (list: string[]) => list.map(v => ({ value: v, label: v }))

type Props = { tests: Test[]; value: Filter; set: (f: Filter) => void; day?: boolean }
/** Module, rule, scenario, outcome, words and day */
export function Filters({ tests, value, set, day }: Props) {
  const box = (label: string, key: keyof Filter, options: { value: string; label: string }[]) => (
    <Field label={label}>
      <Select value={value[key]} onChange={v => set({ ...value, [key]: v })} options={options} placeholder="ALL" />
    </Field>
  )
  return (
    <div style={{ ...grid, ...pad }}>
      {box('MODULE', 'module', same(choices(tests, 'module')))}
      {box('RULE', 'rule', same(choices(tests, 'rule_id')))}
      {box('SCENARIO', 'scenario', same(choices(tests, 'scenario')))}
      {box('OUTCOME', 'status', same(STATES))}
      <Field label="TEST OR NAME">
        <Input value={value.words} maxLength={80} onChange={e => set({ ...value, words: e.target.value })} />
      </Field>
      {day && (
        <Field label="RUN SINCE">
          <Input type="date" value={value.from} onChange={e => set({ ...value, from: e.target.value })} />
        </Field>
      )}
    </div>
  )
}
