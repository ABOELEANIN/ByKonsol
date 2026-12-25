import type { ComponentProps } from 'react'
import { ChoiceField } from '@/features/industrial/parts'
import { RecordWindow } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useYearly'

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="YEARLY RECONCILIATION" {...p} />
)
/** Which fiscal year is worked on */
export const YearChoice = ({ m }: { m: Loaded }) => (
  <div style={{ padding: '12px 16px', maxWidth: 320 }}>
    <ChoiceField
      label="FISCAL YEAR"
      value={m.at?.id ?? ''}
      set={m.choose}
      options={m.home.years.map(y => ({ value: y.id, label: y.code }))}
    />
  </div>
)
