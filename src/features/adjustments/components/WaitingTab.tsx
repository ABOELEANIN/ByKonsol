import { labelIn, Named } from '@/features/industrial/parts'
import { ALL_REGIMES, Money } from '@/features/obligations/parts'
import { AMOUNTS } from '@/features/settlements/parts'
import { Btn, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAdjustments'
import { fromSettlement } from '../lib/forms'

/** Settlements that customs assessed and that are not in the landed cost, or not with their newest amounts */
export function WaitingTab({ m }: { m: Loaded }) {
  const { waiting } = m.home
  return (
    <Card title="SETTLEMENTS NOT IN THE COST YET">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Customs assessed these settlements and the assessment was accepted. When customs changes an assessment, only
          the difference waits here.
        </Hint>
      </div>
      {!waiting.length ? (
        <Empty>Every accepted settlement is in the landed cost.</Empty>
      ) : (
        <Table
          heads={['SETTLEMENT', 'DECLARATION', 'REGIME', ...AMOUNTS.map(a => a.label.toUpperCase()), 'CURRENCY', '']}
        >
          {waiting.map(w => (
            <tr key={w.settlement_id}>
              <Named code={w.settlement_no} below={w.assessment_no} />
              <Td style={nowrap}>
                <Value>
                  {w.declaration_no ?? '—'} / {w.line_no}
                </Value>
              </Td>
              <Td>
                <Word>{labelIn(ALL_REGIMES, w.regime)}</Word>
              </Td>
              {AMOUNTS.map(a => (
                <Money key={a.value} n={w.amounts[a.value]} />
              ))}
              <Td>
                <Value>{w.currency}</Value>
              </Td>
              <Td>
                {w.prepared ? (
                  <Word>In preparation</Word>
                ) : (
                  <Btn small onClick={() => m.form.open(fromSettlement(w))}>
                    PREPARE
                  </Btn>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
