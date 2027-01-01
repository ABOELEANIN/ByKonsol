import { STEPS } from '@/features/clearance/parts'
import { Badge, C } from '@/shared/ui/kit'
import { Value, Word } from '@/shared/ui/register'
import { RESULTS, UNITS, type Used, type Version } from '../lib/rules'

const COLOR: Record<string, string> = {
  ...{ ELIGIBLE: C.green, CONDITIONS: C.amber, DOCUMENTS: C.amber, APPROVAL: C.amber },
  ...{ RESTRICTED: C.red, PROHIBITED: C.red, MANUAL: C.red, INSUFFICIENT: C.muted },
}
export const Result = ({ of }: { of: string }) => <Badge color={COLOR[of] ?? C.faint}>{RESULTS[of] ?? of}</Badge>

const line = { fontSize: 12, color: C.muted }
const Named = ({ label, text }: { label: string; text: string | null }) =>
  text ? (
    <div style={line}>
      <Word>{label}</Word>: <Word>{text}</Word>
    </div>
  ) : null

/** What a rule asks for: its condition, papers, authority, guarantee and period */
export function Asks({ v, authority }: { v: Version | Used; authority?: string }) {
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      <Named label="Condition" text={v.condition} />
      {v.documents?.map(d => (
        <Named key={d} label="Paper or task" text={STEPS[d] ?? d} />
      ))}
      <Named label="Authority" text={authority ?? v.authority} />
      <Named label="Guarantee" text={v.guarantee} />
      <Named label="Calculation" text={v.calculation} />
      {v.deadline_count && v.deadline_unit && (
        <div style={line}>
          <Word>Period</Word>: <Value>{v.deadline_count}</Value> <Word>{UNITS[v.deadline_unit]}</Word>
          {v.deadline_from && (
            <>
              {', '}
              <Word>counted from</Word>: <Word>{v.deadline_from}</Word>
            </>
          )}
        </div>
      )}
    </div>
  )
}
