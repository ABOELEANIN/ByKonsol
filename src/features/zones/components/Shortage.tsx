import { C, Input, Select } from '@/shared/ui/kit'
import { Value, Word } from '@/shared/ui/register'
import { ACCEPTED, dutyOnRest, missing, NONE, type Accepted } from '../lib/shortage'
import { amount, labelIn, type PeriodLine } from '../lib/zones'

type At = Accepted & { counted: string }
type Set = (part: Partial<Accepted>) => void

const Boxes = ({ l, at, set }: { l: PeriodLine; at: At; set: Set }) => (
  <>
    <Select
      aria-label={`Shortage of lot ${l.lot_no}`}
      value={at.accepted_as}
      onChange={accepted_as => set(accepted_as ? { accepted_as } : NONE)}
      options={ACCEPTED}
    />
    {at.accepted_as && (
      <>
        <Input
          type="number"
          min={0}
          max={missing(l.book, at.counted)}
          step="any"
          placeholder="Accepted quantity"
          aria-label={`Accepted quantity of lot ${l.lot_no}`}
          value={at.accepted_qty}
          onChange={e => set({ accepted_qty: e.target.value })}
        />
        {at.accepted_as === 'LOSS_REPORT' && (
          <Input
            type="number"
            min={0}
            max={100}
            step="any"
            placeholder="Share of loss in the report, %"
            aria-label={`Share of loss for lot ${l.lot_no}`}
            value={at.accepted_pct}
            onChange={e => set({ accepted_pct: e.target.value })}
          />
        )}
        <Input
          placeholder="Number of the paper"
          aria-label={`Paper for lot ${l.lot_no}`}
          maxLength={200}
          value={at.accepted_ref}
          onChange={e => set({ accepted_ref: e.target.value })}
        />
      </>
    )}
  </>
)

/** Why a shortage in a free zone is free of duty, and the duty on the part that is not */
export function Shortage({ l, at, set }: { l: PeriodLine; at: At; set?: Set }) {
  if (!missing(l.book, at.counted)) return null
  const duty = dutyOnRest(l, at)
  return (
    <div style={{ display: 'grid', gap: 6, marginTop: 6, minWidth: 200 }}>
      {set ? (
        <Boxes l={l} at={at} set={set} />
      ) : (
        <div>
          <Word>{labelIn(ACCEPTED, at.accepted_as)}</Word>{' '}
          {at.accepted_as && (
            <Value>
              {[at.accepted_qty, at.accepted_pct && `${at.accepted_pct} %`, at.accepted_ref]
                .filter(Boolean)
                .join(' · ')}
            </Value>
          )}
        </div>
      )}
      <div style={{ color: C.faint, fontSize: 12 }}>
        <Word>Duty on the rest, estimate</Word>{' '}
        <Value>{duty === null ? '—' : `${amount(duty)} ${l.currency || ''}`}</Value>
      </div>
    </div>
  )
}
