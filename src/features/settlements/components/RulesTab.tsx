import { Fields } from '@/features/customs/fields'
import { labelIn } from '@/features/industrial/parts'
import { ALL_REGIMES, ANY_REGIME } from '@/features/obligations/parts'
import { Badge, Btn, C, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useSettlements'
import { newRule, ruleFields } from '../lib/forms'
import { ANSWER_STATES, PART_MONTH, STARTS } from '../lib/settlements'
import { FormWindow } from './parts'

/** The rate of the monthly charge, what a part of a month counts, from which day, and the VAT on it */
export function RulesTab({ m }: { m: Loaded }) {
  return (
    <Card
      title="RULES OF THE MONTHLY CHARGE"
      right={
        <Btn small onClick={() => m.rule.open(newRule())}>
          + NEW RULE
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Your own rule goes before the rule for all, and a rule of one regime before the general one. A new rule starts
          on a day; the old one stays for what was settled before. Without a VAT rate the rate of the import declaration
          is used. A new rule is used only after another person approved it.
        </Hint>
      </div>
      <Table
        list="charge-rules"
        heads={[
          ...['REGIME', 'FROM', 'RATE FOR A MONTH', 'PART OF A MONTH', 'COUNTS FROM', 'VAT ON THE CHARGE'],
          ...['WHAT IT STANDS ON', 'WHOSE RULE', 'BY', 'STATUS', ''],
        ]}
      >
        {m.home.rules.map(r => (
          <tr key={r.id}>
            <Td style={{ color: C.text }}>
              <Word>{labelIn([ANY_REGIME, ...ALL_REGIMES], r.regime)}</Word>
            </Td>
            <Td style={nowrap}>
              <Value>{r.valid_from}</Value>
            </Td>
            <Td style={nowrap}>
              <Value>{r.month_pct} %</Value>
            </Td>
            <Td>
              <Word>{labelIn(PART_MONTH, r.part_month)}</Word>
            </Td>
            <Td>
              <Word>{labelIn(STARTS, r.starts_at)}</Word>
            </Td>
            <Td>{r.vat_pct === null ? <Word>As in the declaration</Word> : <Value>{r.vat_pct} %</Value>}</Td>
            <Td>
              <span>{r.basis}</span>
              {!r.confirmed && (
                <div style={{ color: C.amber, fontSize: 12 }}>
                  <Word>Verify statutory applicability before final regulatory posting.</Word>
                </div>
              )}
            </Td>
            <Td>{r.own ? <Word>Your organization</Word> : <Word>For all</Word>}</Td>
            <Td>
              <Value>{r.by ?? ''}</Value>
            </Td>
            <Td>
              <Badge color={r.status === 'APPROVED' ? C.green : r.status === 'PROPOSED' ? C.amber : C.red}>
                {labelIn(ANSWER_STATES, r.status)}
              </Badge>
              <div style={{ color: C.faint, fontSize: 12 }}>
                <Value>{r.decider ?? ''}</Value>
              </div>
            </Td>
            <Td>
              {r.own && r.status === 'PROPOSED' && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Btn small disabled={m.busy} onClick={() => void m.ruleStep(r.id, 'APPROVE')}>
                    APPROVE
                  </Btn>
                  <ReasonButton busy={m.busy} label="REFUSE" run={note => m.ruleStep(r.id, 'REFUSE', note)} />
                </div>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

export function RuleForm({ m }: { m: Loaded }) {
  const f = m.rule.row
  if (!f) return null
  return (
    <FormWindow title="NEW RULE OF THE MONTHLY CHARGE" busy={m.busy} close={m.rule.close} save={() => m.saveRule(f)}>
      <Hint>
        The charge counts from the day the import was registered. Another first day needs a confirmed official source
        that was in force on that day.
      </Hint>
      <Fields specs={ruleFields(m.home.sources)} values={f} set={part => m.rule.change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}
