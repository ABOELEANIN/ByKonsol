import { ReportFiles } from '@/features/documents/print'
import { labelIn } from '@/features/industrial/parts'
import { ALL_REGIMES, Money } from '@/features/obligations/parts'
import { C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAdjustments'
import type { Adjustment } from '../lib/adjustments'
import { GROUPS, REPORT_TITLE, summary } from '../lib/report'
import { counts, grouped } from '../lib/sums'

function Group({ g, live }: { g: (typeof GROUPS)[number]; live: Adjustment[] }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <Card title={g.title.toUpperCase()}>
        <Table
          heads={[
            ...[g.head.toUpperCase(), 'ADJUSTMENTS', 'ALL AMOUNTS', 'COST OF THE GOODS', 'EXPENSE'],
            ...['MONEY TO GET BACK', 'ONLY NOTED', 'CURRENCY'],
          ]}
        >
          {grouped(live, g.by).map(s => (
            <tr key={`${s.name}${s.currency}`}>
              <Td style={{ color: C.text }}>
                {g.words ? <Word>{labelIn(ALL_REGIMES, s.name)}</Word> : <Value>{s.name || '—'}</Value>}
              </Td>
              <Td>
                <Value>{s.count}</Value>
              </Td>
              <Money n={s.whole} />
              <Money n={s.cost} />
              <Money n={s.expense} />
              <Money n={s.back} />
              <Money n={s.memo} />
              <Td>
                <Value>{s.currency}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}

/** What all adjustments change, by declaration, regime, factory and fiscal year: as money paid and as cost of goods */
export function SumsTab({ m }: { m: Loaded }) {
  const live = m.home.adjustments.filter(counts)
  if (!live.length) return <Empty>No approved adjustments yet.</Empty>
  return (
    <>
      <ReportFiles title={REPORT_TITLE} parts={summary(live)} file="landed-cost-adjustments" flash={m.flash} />
      <div style={{ margin: '12px 0' }}>
        <Hint>
          All amounts are what customs asked for or gave back. They are the sum of the cost of goods, the expenses, the
          money that comes back and what is only noted.
        </Hint>
      </div>
      {GROUPS.map(g => (
        <Group key={g.title} g={g} live={live} />
      ))}
    </>
  )
}
