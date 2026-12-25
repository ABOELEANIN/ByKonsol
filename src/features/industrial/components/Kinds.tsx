import { todayIso } from '@/shared/lib/format'
import { Btn, C, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, Table, Tick, Value, Word } from '@/shared/ui/register'
import type { Home, Ica } from '../hooks/useIca'
import { COST, CUSTOMS, labelIn, qty, STOCK, treatmentForm, treatmentOf } from '../lib/ica'
import type { Kind, Treatment } from '../lib/ica'
import { ChoiceField, DayField, FormWindow, NumberField, TextField } from './parts'

const PARTIES: Treatment['party'][] = ['ORGANIZATION', 'ICA']

function Cell({ m, k, party, t }: { m: Ica; k: Kind; party: Treatment['party']; t?: Treatment }) {
  return (
    <Td>
      {t ? (
        <div style={{ fontSize: 12, lineHeight: 1.6 }}>
          <div style={{ color: t.accepted ? C.green : C.red }}>
            <Word>{t.accepted ? 'Accepted' : 'Not accepted'}</Word>
            {t.approved_pct !== null && <Value>{` · ≤ ${qty(t.approved_pct)} %`}</Value>}
          </div>
          <Word>{labelIn(STOCK, t.stock_treatment)}</Word> · <Word>{labelIn(COST, t.cost_treatment)}</Word> ·{' '}
          <Word>{labelIn(CUSTOMS, t.customs_treatment)}</Word>
        </div>
      ) : (
        <span style={{ color: C.faint, fontSize: 12 }}>
          <Word>Not decided</Word>
        </span>
      )}
      <Btn small variant="ghost" onClick={() => m.treatment.open(treatmentForm(k, party, todayIso(), t))}>
        SET
      </Btn>
    </Td>
  )
}

/** The kinds of loss, each with what the organization does with it and what the authority accepts */
export function Kinds({ m, home }: { m: Ica; home: Home }) {
  const today = todayIso()
  return (
    <Card title="KINDS OF LOSS">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Your own treatment and the one of the authority stand side by side. Neither fills in the other, and what is
          not decided stays open.
        </Hint>
      </div>
      <Table heads={['KIND OF LOSS', 'RECOVERABLE', 'OUR TREATMENT', 'TREATMENT OF THE AUTHORITY']}>
        {home.kinds.map(k => (
          <tr key={k.code}>
            <Td style={{ color: C.text }}>
              <Word>{k.name}</Word>
            </Td>
            <Td>
              <Word>{k.recoverable ? 'Yes' : 'No'}</Word>
            </Td>
            {PARTIES.map(party => (
              <Cell key={party} m={m} k={k} party={party} t={treatmentOf(home.treatments, k.code, party, today)} />
            ))}
          </tr>
        ))}
      </Table>
    </Card>
  )
}

export function TreatmentWindow({ m, home }: { m: Ica; home: Home }) {
  const { row: f, change, close } = m.treatment
  if (!f) return null
  const set = (part: Partial<typeof f>) => change(x => ({ ...x, ...part }))
  const kind = home.kinds.find(k => k.code === f.loss_code)
  return (
    <FormWindow title={kind?.name ?? f.loss_code} busy={m.busy} close={close} save={() => m.saveTreatment(f)}>
      <Hint>
        {f.party === 'ICA'
          ? 'What the authority accepts. Enter the paper it stands on.'
          : 'What your organization does with this loss.'}
      </Hint>
      <Tick on={f.accepted} set={accepted => set({ accepted })}>
        This loss is accepted
      </Tick>
      <Tick on={f.physically_recoverable} set={v => set({ physically_recoverable: v })}>
        It can be collected
      </Tick>
      <Tick on={f.commercially_recoverable} set={v => set({ commercially_recoverable: v })}>
        It can be sold or used
      </Tick>
      <div style={{ ...grid, marginTop: 12 }}>
        <ChoiceField
          label="STOCK"
          required
          value={f.stock_treatment}
          options={STOCK}
          set={v => set({ stock_treatment: v })}
        />
        <ChoiceField
          label="COST"
          required
          value={f.cost_treatment}
          options={COST}
          set={v => set({ cost_treatment: v })}
        />
        <ChoiceField
          label="CUSTOMS"
          required
          value={f.customs_treatment}
          options={CUSTOMS}
          none="Choose the treatment"
          set={v => set({ customs_treatment: v })}
        />
        <NumberField
          label="ACCEPTED UP TO, IN PERCENT"
          value={f.approved_pct}
          set={approved_pct => set({ approved_pct })}
        />
        <ChoiceField
          label="PERCENT OF"
          value={f.basis}
          options={[
            { value: 'GROSS', label: 'Gross quantity' },
            { value: 'NET', label: 'Net quantity' },
          ]}
          set={basis => set({ basis })}
        />
        <TextField label="WHAT HAPPENS WITH IT" max={500} value={f.disposal} set={disposal => set({ disposal })} />
        <TextField label="PAPER IT STANDS ON" max={500} value={f.evidence} set={evidence => set({ evidence })} />
        <DayField label="VALID FROM" required value={f.valid_from} set={valid_from => set({ valid_from })} />
      </div>
    </FormWindow>
  )
}
