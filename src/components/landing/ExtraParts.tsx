'use client'
import { useState } from 'react'
import type { LandingContent } from './content'
import type { EditApi } from './LandingParts'
import { Field } from './sections/Field'
import { Workspace } from './workspace/Workspace'

type Extras = LandingContent['extras']
export type Props = { x: Extras; edit?: EditApi | null; up: (change: (page: LandingContent) => void) => void }

/** The sample workspace with its heading */
export function Studio({ x, edit, up }: Props) {
  const part = {
    of: x.studio,
    editor: { edit, set: (fn: (p: Extras['studio']) => void) => up(n => fn(n.extras.studio)) },
  }
  return (
    <div className="lv-sec studio" id="studio">
      <Field as="p" className="section-label" hint="Workspace label" name="label" {...part} />
      <Field as="h2" className="section-title" hint="Workspace title" name="title" {...part} />
      <Field as="p" className="intro" multiline hint="Workspace introduction" name="intro" {...part} />
      <Workspace />
      <Field as="p" className="local" multiline hint="Workspace note" name="local" {...part} />
    </div>
  )
}

const COSTS = [
  { label: 'Goods value', start: 24000 },
  { label: 'Freight', start: 2100 },
  { label: 'Duty amount', start: 1200 },
  { label: 'Other costs', start: 700 },
]
const UNITS = { label: 'Units received', start: 1000 }
const START = [...COSTS, UNITS].map(f => f.start)
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

function CostResult({ values }: { values: number[] }) {
  const units = values[COSTS.length]
  const costs = values.slice(0, COSTS.length)
  const valid = values.every(Number.isFinite) && units > 0
  const total = costs.reduce((sum, n) => sum + n, 0)
  const money = (n: number) => (valid ? usd.format(n) : '—')
  return (
    <div className="result" aria-live="polite">
      <span>Cost per unit</span>
      <strong>{money(total / units)}</strong>
      <div className="bar" aria-hidden="true">
        {costs.map((n, i) => (
          <i key={i} style={{ width: `${valid && total ? (n / total) * 100 : 0}%` }} />
        ))}
      </div>
      {COSTS.map((f, i) => (
        <div className="amount" key={f.label}>
          <span>{f.label}</span>
          <b>{money(costs[i])}</b>
        </div>
      ))}
      <div className="total">
        Total landed cost
        <b>{valid ? usd.format(total) : 'Check inputs'}</b>
      </div>
    </div>
  )
}

/** What one unit costs when all costs are spread evenly */
export function Cost({ x, edit, up }: Props) {
  const [values, setValues] = useState(START)
  const part = {
    of: x.cost,
    editor: { edit, set: (fn: (p: Extras['cost']) => void) => up(n => fn(n.extras.cost)) },
  }
  const type = (at: number, input: HTMLInputElement) => {
    const amount = input.validity.valid ? input.valueAsNumber : NaN
    setValues(old => old.map((n, i) => (i === at ? amount : n)))
  }
  return (
    <div className="lab lv-sec" id="cost">
      <div>
        <Field as="p" className="section-label" hint="Cost example label" name="label" {...part} />
        <Field as="h2" className="section-title" hint="Cost example title" name="title" {...part} />
        <Field as="p" multiline hint="Cost example introduction" name="intro" {...part} />
        <form className="inputs" onSubmit={e => e.preventDefault()} onReset={() => setValues(START)}>
          {[...COSTS, UNITS].map((f, i) => (
            <label key={f.label}>
              {f.label}
              <input
                type="number"
                defaultValue={f.start}
                required
                min={f === UNITS ? 1 : 0}
                max={999999999}
                step={f === UNITS ? 1 : 0.01}
                onChange={e => type(i, e.currentTarget)}
              />
            </label>
          ))}
          <button type="reset">Reset example</button>
        </form>
      </div>
      <CostResult values={values} />
    </div>
  )
}

/** Questions and answers */
export function Faq({ x, edit, up }: Props) {
  const title = { edit, set: (fn: (p: Extras['faq']) => void) => up(n => fn(n.extras.faq)) }
  return (
    <div className="faq lv-sec">
      <Field as="h2" className="section-title" hint="Questions title" of={x.faq} name="title" editor={title} />
      {x.faq.items.map((item, i) => {
        const part = {
          of: item,
          editor: { edit, set: (fn: (p: typeof item) => void) => up(n => fn(n.extras.faq.items[i])) },
        }
        // while the page is edited every answer is open, and a click on a question types in it
        if (edit)
          return (
            <div key={i}>
              <Field as="h3" hint="Question" name="q" {...part} />
              <Field as="p" multiline hint="Answer" name="a" {...part} />
            </div>
          )
        return (
          <details key={i} open={i === 0}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        )
      })}
    </div>
  )
}
