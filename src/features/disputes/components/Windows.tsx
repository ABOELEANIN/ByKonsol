import { Fields, type FieldSpec, type Values } from '@/features/customs/fields'
import { RecordWindow } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRegister'
import { disputeFields, DONE_FIELDS, findingFields, mandateFields, stepFields } from '../lib/disputes'

type Props = {
  title: string
  w: Loaded['dispute']
  busy: boolean
  save: (v: Values) => unknown
  specs: (v: Values) => FieldSpec[]
  /** What else changes with a field */
  also?: (part: Values) => Values
}
function Window({ title, w, busy, save, specs, also }: Props) {
  const v = w.row
  if (!v) return null
  return (
    <RecordWindow kicker="COMPLIANCE & DISPUTES" title={title} busy={busy} close={w.close} save={() => save(v)}>
      <Fields specs={specs(v)} values={v} set={part => w.change(x => ({ ...x, ...part, ...also?.(part) }))} />
    </RecordWindow>
  )
}

/** Every window that changes something */
export function Windows({ m }: { m: Loaded }) {
  const { busy, home } = m
  return (
    <>
      <Window
        {...{ title: 'DISPUTE WITH CUSTOMS', w: m.dispute, busy, save: m.saveDispute }}
        specs={v => disputeFields(v, home)}
        also={(part): Values => ('declaration' in part ? { line: '' } : {})}
      />
      <Window {...{ title: 'NEXT STEP OF THE DISPUTE', w: m.step, busy, save: m.saveStep }} specs={stepFields} />
      <Window
        {...{ title: 'FINDING OR ACTION', w: m.finding, busy, save: m.saveFinding }}
        specs={v => findingFields(v, home)}
      />
      <Window {...{ title: 'DONE', w: m.done, busy, save: m.saveDone }} specs={() => DONE_FIELDS} />
      <Window
        {...{ title: 'MANDATE OF A CUSTOMS BROKER', w: m.mandate, busy, save: m.saveMandate }}
        specs={() => mandateFields(home)}
      />
    </>
  )
}
