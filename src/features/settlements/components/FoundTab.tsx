import { labelIn, Named, qty } from '@/features/industrial/parts'
import { ALL_REGIMES, Money } from '@/features/obligations/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useSettlements'
import { fromReport } from '../lib/forms'
import { TREATMENTS, type Found } from '../lib/settlements'

const cause = (f: Found) => `${f.year}: ${f.product} ← ${f.material}, ${qty(f.qty)} ${f.uom ?? ''}`

/** Material over the accepted figures that a yearly report found: a person decides whether it is settled */
export function FoundTab({ m }: { m: Loaded }) {
  const { found } = m.home
  return (
    <Card title="FOUND BY THE YEARLY REPORT">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The yearly report found more material used than the authority accepts. Only the duty on what is too much is
          proposed, line by line. Nothing is owed until you prepare a settlement and customs assesses it.
        </Hint>
      </div>
      {!found.length ? (
        <Empty>Nothing waits here. Prepare the yearly report on the page YEARLY RECONCILIATION.</Empty>
      ) : (
        <Table
          heads={['YEAR', 'DECLARATION', 'REGIME', 'GOODS', 'TOO MUCH', 'DUTY', 'VAT', 'CURRENCY', 'WHAT IT MEANS', '']}
        >
          {found.map(f => (
            <tr key={`${f.report_id}${f.line_id}${f.product}${f.material}`}>
              <Td style={{ ...nowrap, color: C.text }}>
                <Value>{f.year}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {f.declaration_no ?? '—'} / {f.line_no}
                </Value>
              </Td>
              <Td>
                <Word>{labelIn(ALL_REGIMES, f.regime)}</Word>
              </Td>
              <Named code={f.product} below={f.material} />
              <Td style={nowrap}>
                <Value>
                  {qty(f.qty)} {f.uom}
                </Value>
              </Td>
              <Money n={f.duty} />
              <Money n={f.vat} />
              <Td>
                <Value>{f.currency}</Value>
              </Td>
              <Td>
                <Word>{labelIn(TREATMENTS, f.treatment)}</Word>
              </Td>
              <Td>
                <Btn small onClick={() => m.form.open(fromReport(f, cause(f)))}>
                  PREPARE
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
