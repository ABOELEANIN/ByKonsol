import { labelIn, Num, Part } from '@/features/industrial/parts'
import { Money } from '@/features/obligations/parts'
import { AMOUNTS } from '@/features/settlements/parts'
import { C, Td } from '@/shared/ui/kit'
import { Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { FX_KINDS, type Adjustment } from '../lib/adjustments'
import { rateText } from '../lib/sums'

/** What customs asked for in its currency, and the same in the currency of the books */
export function Currencies({ a }: { a: Adjustment }) {
  const rate = rateText(a)
  if (!rate) return null
  return (
    <>
      <p style={{ fontSize: 13 }}>
        <Word>Exchange rate</Word>: <Value>{rate}</Value>
      </p>
      <Table heads={['AMOUNT', a.source_currency, a.currency]}>
        {a.parts.map(p => (
          <tr key={p.code}>
            <Td style={{ color: C.text }}>
              <Word>{labelIn(AMOUNTS, p.code)}</Word>
            </Td>
            <Money n={p.source_amount} />
            <Money n={p.amount} />
          </tr>
        ))}
      </Table>
      {a.fx_rounding !== 0 && (
        <p style={{ fontSize: 13 }}>
          <Word>Difference from rounding</Word>: <Value>{`${a.fx_rounding} ${a.currency}`}</Value>
        </p>
      )}
    </>
  )
}

/** Exchange differences, apart from the duty, the charge and the VAT */
export function RateDifferences({ a }: { a: Adjustment }) {
  if (!a.fx_differences.length) return null
  return (
    <Part title="EXCHANGE DIFFERENCES">
      <Hint>
        They come from the exchange rate, not from customs. They are booked on the page CHECK AGAINST THE BOOKS.
      </Hint>
      <Table heads={['DAY', 'CAUSE', 'REFERENCE', a.source_currency, 'RATE IN THE BOOKS', 'RATE THEN', a.currency]}>
        {a.fx_differences.map(d => (
          <tr key={`${d.kind} ${d.reference}`}>
            <Td style={nowrap}>
              <Value>{d.happened_on}</Value>
            </Td>
            <Td>
              <Word>{labelIn(FX_KINDS, d.kind)}</Word>
            </Td>
            <Td>
              <Value>{d.reference}</Value>
            </Td>
            <Money n={d.source_amount} />
            <Num n={d.rate_books} />
            <Num n={d.rate_then} />
            <Money n={d.amount} />
          </tr>
        ))}
      </Table>
    </Part>
  )
}
