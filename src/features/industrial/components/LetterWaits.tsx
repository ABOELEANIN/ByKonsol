import Link from '@/shared/lib/nav'
import { C, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import { labelIn, money, type Opt } from '../lib/ica'
import { Named, Num } from './parts'

/** What an export used of goods under temporary admission that is not settled: no accepted figures cover it, or customs has not released it */
export type LetterWait = {
  declaration_id: string
  declaration_no: string | null
  line_id: string
  line_no: number
  item_code: string
  product: string
  letter: string | null
  why:
    | ('NO_LETTER' | 'NOT_IN_LETTER' | 'ABOVE_LETTER' | 'REST_OF_EXPORT' | 'REST_NOT_RECORDED')
    | ('NO_EXPORT' | 'NOT_SUBMITTED' | 'WAITS_CUSTOMS')
  /** The export declarations that used it */
  exports?: string[]
  used: number
  waiting: number
  uom: string | null
  /** Null when the taxes or the rate of exchange of the declaration are not known */
  amount: number | null
  currency: string
}

const WHY: Opt[] = [
  { value: 'NO_LETTER', label: 'No letter for this product' },
  { value: 'NOT_IN_LETTER', label: 'The material is not in the letter' },
  { value: 'ABOVE_LETTER', label: 'More was used than the letter accepts' },
  { value: 'REST_OF_EXPORT', label: 'Other goods of the same export declaration still need a letter' },
  { value: 'REST_NOT_RECORDED', label: 'The export consumption is not saved for all goods of the export declaration' },
  { value: 'NO_EXPORT', label: 'The use names no export declaration' },
  { value: 'NOT_SUBMITTED', label: 'Not submitted to customs yet' },
  { value: 'WAITS_CUSTOMS', label: 'Submitted, waits for the customs release letter' },
]

/** The first three of a list, and how many more there are */
const few = (list: string[]) => list.slice(0, 3).join(', ') + (list.length > 3 ? ` +${list.length - 3}` : '')

/** Duty and VAT that stay suspended until the Industrial Control Authority accepts the use and the waste, and customs released it. Nothing waits: nothing is shown. */
export function LetterWaits({ waits = [] }: { waits?: LetterWait[] }) {
  if (!waits.length) return null
  return (
    <>
      <Card
        title="TEMPORARY ADMISSION THAT IS NOT SETTLED"
        right={
          <span style={{ display: 'flex', gap: 14, fontSize: 13 }}>
            <Link href="/customs/ica" style={{ color: C.blue }}>
              ENTER THE LETTER
            </Link>
            <Link href="/customs/claims?tab=TAD" style={{ color: C.blue }}>
              SETTLE WITH CUSTOMS
            </Link>
          </span>
        }
      >
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            Under temporary admission, duty and VAT stay suspended and their guarantee stays in use until the Industrial
            Control Authority accepted what the export used, waste included, and customs released it.
          </Hint>
          <Hint>
            An import declaration is settled in parts. An export declaration is settled only as a whole: all its goods
            wait until the last of them can be settled.
          </Hint>
        </div>
        <Table
          list="letter-waits"
          heads={['DECLARATION', 'MATERIAL', 'PRODUCT', 'WHY', 'USED', 'WAITS', 'UNIT', 'STAYS SUSPENDED', 'CURRENCY']}
        >
          {waits.map(w => (
            <tr key={[w.line_id, w.item_code, w.product, w.letter, w.why].join()}>
              <Td style={{ ...nowrap, color: C.text }}>
                <Value>
                  {w.declaration_no ?? '—'} / {w.line_no}
                </Value>
              </Td>
              <Named code={w.item_code} />
              <Named code={w.product} below={w.letter} />
              <Td>
                <Word>{labelIn(WHY, w.why)}</Word>
                {!!w.exports?.length && (
                  <div style={{ color: C.faint, fontSize: 12 }}>
                    <Value>{few(w.exports)}</Value>
                  </div>
                )}
              </Td>
              <Num n={w.used} />
              <Num n={w.waiting} />
              <Td>
                <Value>{w.uom ?? ''}</Value>
              </Td>
              <Td style={{ ...num, color: C.amber }}>
                <Value>{w.amount === null ? '—' : money(w.amount)}</Value>
              </Td>
              <Td>
                <Value>{w.currency}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      <div style={{ height: 14 }} />
    </>
  )
}
