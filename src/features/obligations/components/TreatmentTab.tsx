import { Fields } from '@/features/customs/fields'
import { labelIn } from '@/features/industrial/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useObligations'
import { newTreatment, treatmentFields } from '../lib/forms'
import { ACCOUNTING, ANY_REGIME, CHARGES, RECOVERY, REGIMES } from '../lib/obligations'
import { FormWindow } from './parts'

/** How each charge is booked and whether it comes back, by regime and from which day */
export function TreatmentTab({ m }: { m: Loaded }) {
  const { treatments } = m.home
  return (
    <Card
      title="TREATMENT OF EACH CHARGE"
      right={
        <Btn small onClick={() => m.treatment.open(newTreatment())}>
          + NEW TREATMENT
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Duty and VAT are not treated alike, so nothing is set for you. Finance decides each one and writes down what
          it stands on. A treatment of one regime goes before the general one, and a new day starts a new treatment.
        </Hint>
      </div>
      {!treatments.length ? (
        <Empty>No treatment set yet.</Empty>
      ) : (
        <Table
          heads={[
            'CHARGE',
            'REGIME',
            'FROM',
            'IN THE BOOKS',
            'DOES IT COME BACK',
            'ACCOUNT',
            'WHAT IT STANDS ON',
            'BY',
          ]}
        >
          {treatments.map(t => (
            <tr key={t.id}>
              <Td style={{ color: C.text }}>
                <Word>{labelIn(CHARGES, t.component)}</Word>
              </Td>
              <Td>
                <Word>{labelIn([ANY_REGIME, ...REGIMES], t.regime)}</Word>
              </Td>
              <Td style={nowrap}>
                <Value>{t.valid_from}</Value>
              </Td>
              <Td>
                <Word>{labelIn(ACCOUNTING, t.accounting)}</Word>
              </Td>
              <Td>
                <Word>{labelIn(RECOVERY, t.recovery)}</Word>
              </Td>
              <Td>
                <Value>{t.account ?? ''}</Value>
              </Td>
              <Td>
                <Typed>{t.basis}</Typed>
              </Td>
              <Td>
                <Value>{t.by ?? ''}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function TreatmentForm({ m }: { m: Loaded }) {
  const f = m.treatment.row
  if (!f) return null
  return (
    <FormWindow title="NEW TREATMENT" busy={m.busy} close={m.treatment.close} save={() => m.saveTreatment(f)}>
      <Fields specs={treatmentFields} values={f} set={part => m.treatment.change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}
