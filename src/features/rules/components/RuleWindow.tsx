import { useMemo } from 'react'
import { PURPOSES, ROUTES, STEPS } from '@/features/clearance/parts'
import { Fields } from '@/features/customs/fields'
import { Hint, RecordWindow, Tick } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRules'
import { legalFields, listOf, mainFields, purposesFor, routesFor, SIDES, toggled } from '../lib/rules'

type Opt = { value: string; label: string }
type Part = Record<string, string>
const named = (list: { code: string; name: string }[]): Opt[] => list.map(x => ({ value: x.code, label: x.name }))
const worded = (words: Record<string, string>, codes = Object.keys(words)): Opt[] =>
  codes.map(value => ({ value, label: words[value] ?? value }))

/** One list of the scope. Nothing ticked means that the rule counts for all of them. */
function Choices({
  of,
  title,
  options,
  v,
  set,
}: {
  of: string
  title: string
  options: Opt[]
  v: Part
  set: (p: Part) => void
}) {
  const chosen = listOf(v[of])
  if (!options.length) return null
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <legend style={{ fontSize: 12, padding: 0, marginBottom: 6 }}>{title}</legend>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', maxHeight: 190, overflowY: 'auto' }}>
        {options.map(o => (
          <Tick key={o.value} on={chosen.includes(o.value)} set={() => set({ [of]: toggled(v[of], o.value) })}>
            {o.label}
          </Tick>
        ))}
      </div>
    </fieldset>
  )
}

/** One rule: what it answers, for whom and for which goods, and the law it stands on */
export function RuleWindow({ v, m }: { v: Part; m: Loaded }) {
  const h = m.home
  const [main, legal] = useMemo(() => [mainFields(h), legalFields(h)], [h])
  const set = (part: Part) => m.form.change(was => ({ ...was, ...part }))
  const lists = [
    { of: 'documents', title: 'PAPERS AND TASKS IT ASKS FOR', options: worded(STEPS, h.steps) },
    { of: 'sides', title: 'OUR ORGANIZATION IS IN', options: worded(SIDES) },
    { of: 'regimes', title: 'OPERATING REGIMES', options: named(h.regimes) },
    { of: 'activities', title: 'TYPES OF ORGANIZATION', options: named(h.activities) },
    { of: 'purposes', title: 'PURPOSES', options: worded(PURPOSES, purposesFor(v.direction, Object.keys(PURPOSES))) },
    { of: 'routes', title: 'ROUTES', options: worded(ROUTES, routesFor(v.direction, h.routes)) },
  ]
  return (
    <RecordWindow
      kicker="CUSTOMS RULES"
      title={v.rule ? 'Change the rule' : 'New rule'}
      busy={m.busy}
      close={m.form.close}
      save={() => void m.save(v)}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        {h.may_share && !v.rule && (
          <Tick on={v.shared === 'true'} set={on => set({ shared: String(on) })}>
            For every organization
          </Tick>
        )}
        <Fields specs={main} values={v} set={set} />
        <Hint>
          Leave a list empty when the rule counts for all of them. An HS code can be short: 85 covers every code that
          begins with 85.
        </Hint>
        {lists.map(l => (
          <Choices key={l.of} {...l} v={v} set={set} />
        ))}
        <Fields specs={legal} values={v} set={set} />
        <Hint>A rule that was approved is never changed. Your change is kept as a new version, as a draft.</Hint>
      </div>
    </RecordWindow>
  )
}
