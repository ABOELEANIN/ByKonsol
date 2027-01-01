import { Fields, type Values } from '@/features/customs/fields'
import { PlacePicker } from '@/features/customs/places'
import { Field } from '@/shared/ui/kit'
import { grid, RecordWindow } from '@/shared/ui/register'
import type { TransitWork } from '../hooks/useTransit'
import { PLAN_FIELDS, STEP_FIELDS } from '../lib/transit'

function Plan({ m }: { m: TransitWork }) {
  const v = m.plan.row
  if (!v) return null
  const set = (part: Values) => m.plan.change(x => ({ ...x, ...part }))
  return (
    <RecordWindow
      {...{ kicker: 'TRANSIT', title: 'PLAN OF THE TRANSIT', busy: m.busy }}
      close={m.plan.close}
      save={() => m.savePlan(v)}
    >
      <div style={{ ...grid, marginBottom: 12 }}>
        <Field label="CUSTOMS OFFICE OF DEPARTURE">
          <PlacePicker
            role="POF_IMPORT"
            value={v.origin_office ?? ''}
            onChange={origin_office => set({ origin_office })}
          />
        </Field>
        <Field label="CUSTOMS OFFICE OF ARRIVAL">
          <PlacePicker
            role="POF_IMPORT"
            value={v.destination_office ?? ''}
            onChange={destination_office => set({ destination_office })}
          />
        </Field>
      </div>
      <Fields specs={PLAN_FIELDS} values={v} set={set} />
    </RecordWindow>
  )
}

/** The plan of a transit, and a step for goods that are late */
export function Windows({ m }: { m: TransitWork }) {
  const v = m.step.row
  return (
    <>
      <Plan m={m} />
      {v && (
        <RecordWindow
          {...{ kicker: 'TRANSIT', title: 'WHAT WAS DONE', busy: m.busy }}
          close={m.step.close}
          save={() => m.saveStep(v)}
        >
          <Fields specs={STEP_FIELDS} values={v} set={(part: Values) => m.step.change(x => ({ ...x, ...part }))} />
        </RecordWindow>
      )}
    </>
  )
}
