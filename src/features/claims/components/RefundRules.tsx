import { Fields, type FieldSpec } from '@/features/customs/fields'
import { Btn, C, Td } from '@/shared/ui/kit'
import { Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { todayIso } from '@/shared/lib/format'
import { useRefundRules, type RefundRulesHome } from '../hooks/useRefundRules'
import { FormWindow } from './parts'

const fields = (h: RefundRulesHome): FieldSpec[] => [
  { key: 'refund_pct', label: 'HOW MUCH OF THE DUTY COMES BACK %', kind: 'number', required: true },
  { key: 'return_months', label: 'MONTHS TO SEND THEM BACK', kind: 'number', required: true },
  { key: 'effective_from', label: 'FROM', kind: 'day', required: true },
  { key: 'basis', label: 'WHAT IT STANDS ON', required: true, max: 1000 },
  {
    ...{ key: 'source_id', label: 'LEGAL SOURCE', kind: 'choice', none: 'None' },
    options: h.sources.map(s => ({ value: s.id, label: s.name })),
  },
]

/** How much comes back for refused goods and how soon they have to leave: a rule of its own, apart from drawback */
export function RefundRules({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const m = useRefundRules(flash)
  const [h, f] = [m.home, m.form.row]
  if (!h) return null
  return (
    <div style={{ padding: '10px 14px' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Hint>
          The refund for refused goods has a rule of its own. A change of the drawback rules does not touch it.
        </Hint>
        {h.can_edit && (
          <Btn small variant="ghost" onClick={() => m.form.open({ effective_from: todayIso() })}>
            + NEW RULE
          </Btn>
        )}
      </div>
      <Table
        heads={['COUNTRY', 'DUTY THAT COMES BACK', 'MONTHS TO SEND THEM BACK', 'FROM', 'UNTIL', 'WHAT IT STANDS ON']}
      >
        {h.rules.map(r => (
          <tr key={r.id}>
            <Td>
              <Value>{r.country_code}</Value>
            </Td>
            <Td style={nowrap}>
              <Value>{r.refund_pct} %</Value>
            </Td>
            <Td>
              <Value>{r.return_months}</Value>
            </Td>
            <Td style={nowrap}>
              <Value>{r.effective_from}</Value>
            </Td>
            <Td style={nowrap}>
              <Value>{r.effective_to ?? ''}</Value>
            </Td>
            <Td>
              <span>{r.basis}</span>
              {!r.confirmed && (
                <div style={{ color: C.amber, fontSize: 12 }}>
                  <Word>Verify statutory applicability before final regulatory posting.</Word>
                </div>
              )}
            </Td>
          </tr>
        ))}
      </Table>
      {f && (
        <FormWindow title="NEW RULE FOR REFUSED GOODS" busy={m.busy} close={m.form.close} save={() => m.save(f)}>
          <Fields specs={fields(h)} values={f} set={part => m.form.change(x => ({ ...x, ...part }))} />
        </FormWindow>
      )}
    </div>
  )
}
