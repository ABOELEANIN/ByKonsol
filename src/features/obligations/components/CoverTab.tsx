import { labelIn } from '@/features/industrial/parts'
import { Calculation } from '@/shared/ui/Calculation'
import { C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useObligations'
import { ALL_REGIMES } from '../lib/obligations'
import { coverSteps } from '../lib/steps'
import { Money } from './parts'

/** Suspended and deferred amounts beside the guarantees that cover them now */
export function CoverTab({ m }: { m: Loaded }) {
  const { cover } = m.home
  return (
    <Card title="WHAT THE GUARANTEES COVER">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Suspended and deferred charges need a guarantee. A guarantee that has ended covers nothing. One in another
          currency is told here, not converted.
        </Hint>
      </div>
      {!cover.length ? (
        <Empty>Nothing needs a guarantee now.</Empty>
      ) : (
        <Table
          list="guarantee-cover"
          heads={['DECLARATION', 'REGIME', 'NEEDS COVER', 'COVERED', 'WITHOUT A GUARANTEE', 'CURRENCY', '']}
        >
          {cover.map(c => (
            <tr key={c.declaration_id}>
              <Td style={{ ...nowrap, color: C.text }}>
                <Value>{c.declaration_no ?? '—'}</Value>
              </Td>
              <Td>
                <Word>{labelIn(ALL_REGIMES, c.regime)}</Word>
              </Td>
              <Money n={c.needed} />
              <Money n={c.covered} />
              <Money n={c.unsecured} color={c.unsecured > 0 ? C.red : undefined} />
              <Td>
                <Value>{c.currency}</Value>
                {c.other_currency && (
                  <div>
                    <Word>A guarantee in another currency is in use too.</Word>
                  </div>
                )}
              </Td>
              <Td>
                <Calculation steps={coverSteps(c)} />
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
