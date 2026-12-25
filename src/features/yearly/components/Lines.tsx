import { labelIn, Named, Num } from '@/features/industrial/parts'
import { ALL_REGIMES, Money } from '@/features/obligations/parts'
import { TREATMENTS } from '@/features/settlements/parts'
import { C, Td } from '@/shared/ui/kit'
import { nowrap, Table, Value, Word } from '@/shared/ui/register'
import { FLAGS, type Line } from '../lib/yearly'

const over = (l: Line) => (l.excess ?? 0) > 0

/** Used against accepted, for each product, material, stage and lot: a gain in one never covers a loss in another */
export function Lines({ lines }: { lines: Line[] }) {
  return (
    <Table
      list="yearly-report"
      heads={[
        ...['PRODUCT', 'MATERIAL', 'LOT', 'DECLARATION', 'REGIME', 'UNIT', 'PRODUCED', 'OWN STANDARD', 'SUBMITTED'],
        ...[
          'ACCEPTED',
          'REALLY USED',
          'TOO MUCH',
          'LESS THAN ACCEPTED',
          'DUTY',
          'CURRENCY',
          'WHAT IT MEANS',
          'TO CHECK',
        ],
      ]}
    >
      {lines.map((l, i) => (
        <tr key={i}>
          <Named code={l.product} below={[l.site_code, l.stage].filter(Boolean).join(' · ')} />
          <Named code={l.material} below={l.material_name} />
          <Td>
            <Value>{l.lot_no ?? ''}</Value>
          </Td>
          <Td style={nowrap}>
            <Value>{l.declaration_no ? `${l.declaration_no} / ${l.line_no}` : ''}</Value>
          </Td>
          <Td>
            <Word>{labelIn(ALL_REGIMES, l.regime)}</Word>
          </Td>
          <Td>
            <Value>{l.uom ?? ''}</Value>
          </Td>
          <Num n={l.produced} />
          <Num n={l.standard} />
          <Num n={l.submitted} />
          <Num n={l.accepted} />
          <Num n={l.actual} />
          <Num n={l.excess} bad={over(l)} />
          <Num n={l.favourable} />
          <Money n={l.duty} />
          <Td>
            <Value>{l.currency ?? ''}</Value>
          </Td>
          <Td>{over(l) && <Word>{labelIn(TREATMENTS, l.treatment)}</Word>}</Td>
          <Td style={{ color: C.amber }}>
            {l.flags.map(f => (
              <div key={f}>
                <Word>{labelIn(FLAGS, f)}</Word>
              </div>
            ))}
          </Td>
        </tr>
      ))}
    </Table>
  )
}
