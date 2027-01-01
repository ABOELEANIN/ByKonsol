import { Empty, Td } from '@/shared/ui/kit'
import { Card, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAuthorities'
import { DAYS, ruleForm } from '../lib/authorities'
import { Small } from './parts'

/** How many days each authority gives. One list for everybody; the Portal Super Admin keeps it. */
export function DayRules({ m }: { m: Loaded }) {
  const edit = m.home.super
  return (
    <Card title="LAST DAYS">
      {m.rules.length === 0 ? (
        <Empty>No last days yet.</Empty>
      ) : (
        <Table
          list="authority-days"
          heads={['AUTHORITY', 'LAST DAY', 'DAYS', 'DAYS FOR FOOD', 'SOURCE', ...(edit ? [''] : [])]}
        >
          {m.rules.map(r => (
            <tr key={r.authority + r.kind}>
              <Td>
                <Value>{r.authority}</Value>
              </Td>
              <Td>
                <Word>{DAYS[r.kind] ?? r.kind}</Word>
              </Td>
              <Td>
                <Value>{r.days}</Value>
              </Td>
              <Td>
                <Value>{r.food}</Value>
              </Td>
              <Td>
                <Value>{r.source}</Value>
              </Td>
              {edit && (
                <Td>
                  <Small press={() => m.rule.open(ruleForm(r))}>EDIT</Small>
                </Td>
              )}
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
