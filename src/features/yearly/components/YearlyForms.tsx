import { Fields, type FieldSpec, type Values } from '@/features/customs/fields'
import type { Loaded } from '../hooks/useYearly'
import { makeFields, periodFields, stepFields, yearFields } from '../lib/forms'
import { WRITTEN } from '../lib/workflow'
import { FormWindow } from './parts'

type Win = Loaded['year']
type OneForm = { title: string; win: Win; specs: (f: Values) => FieldSpec[]; save: (f: Values) => void; busy: boolean }

function OneForm({ title, win, specs, save, busy }: OneForm) {
  const f = win.row
  if (!f) return null
  return (
    <FormWindow title={title} busy={busy} close={win.close} save={() => save(f)}>
      <Fields specs={specs(f)} values={f} set={part => win.change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}

export function YearlyForms({ m }: { m: Loaded }) {
  const { busy } = m
  const step = m.step.row?.step ?? ''
  return (
    <>
      <OneForm
        {...{ busy, title: 'FISCAL YEAR', win: m.year, save: m.saveYear }}
        specs={() => yearFields(m.home.people)}
      />
      <OneForm {...{ busy, title: 'PERIOD', win: m.period, save: m.savePeriod }} specs={f => periodFields(!!f.id)} />
      <OneForm
        {...{ busy, title: WRITTEN.find(w => w.value === step)?.label ?? '', win: m.step, save: m.saveStep }}
        specs={() => stepFields(step)}
      />
      <OneForm
        {...{ busy, title: 'NEW VERSION OF THE REPORT', win: m.version, save: m.makeAgain }}
        specs={() => makeFields}
      />
    </>
  )
}
