import { TAXES } from '@/features/customs/names'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useFinance'
import { type File, figuresForm, type Line, payForm, sumOf, type Tax, varianceOf } from '../lib/finance'
import { Goods, Money, Small, Variance } from './parts'
import { Values } from './ValuesView'
import { Versions } from './Versions'

/** An extra duty that only some goods of the code pay: the app says it and counts nothing */
const Maybe = ({ l }: { l: Line }) =>
  l.remedies
    .filter(r => !r.whole)
    .map(r => (
      <div key={r.kind} style={{ color: C.orange, fontSize: 12 }}>
        <Word>{TAXES[r.kind]}</Word> <Value>{`${Number(r.rate)}% · ${r.decision}`}</Value> · <Typed>{r.goods}</Typed>
      </div>
    ))

const papers = (t: Tax) => [t.broker_row?.reference, t.customs_row?.reference].filter(Boolean).join(' · ') || '—'
function TaxRow({ l, t, first }: { l: Line; t: Tax; first: boolean }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{l.line}</Value> · <Goods item={l.item} name={l.name} />
        {first && <Maybe l={l} />}
      </Td>
      <Td>
        <Value>{l.hs}</Value>
      </Td>
      <Td>
        <Word>{TAXES[t.tax] ?? t.tax}</Word>
      </Td>
      <Td>
        <Value>{t.rate === null ? '—' : `${Number(t.rate)}%`}</Value>
      </Td>
      <Money n={t.estimate} />
      <Money n={t.broker} />
      <Money n={t.customs} />
      <Money n={t.paid} bold />
      <Variance n={varianceOf(t)} />
      <Td>
        <Value>{papers(t)}</Value>
      </Td>
    </tr>
  )
}

function Figures({ f, m }: { f: File; m: Loaded }) {
  const sums = {
    estimate: sumOf(f.lines, 'estimate'),
    customs: sumOf(f.lines, 'customs'),
    paid: sumOf(f.lines, 'paid'),
  }
  const { may } = m.home
  return (
    <Card
      title={`DUTY AND TAXES · ${f.currency}`}
      right={
        may && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Small press={() => m.figures.open(figuresForm(f, 'BROKER'))}>FIGURES OF THE BROKER</Small>
            <Small off={f.status === 'DRAFT'} press={() => m.figures.open(figuresForm(f, 'CUSTOMS'))}>
              ASSESSMENT OF CUSTOMS
            </Small>
            <Btn small disabled={f.suspended || f.status === 'DRAFT'} onClick={() => m.pay.open(payForm(f))}>
              + PAYMENT
            </Btn>
          </div>
        )
      }
    >
      <Table
        list="customs-finance-taxes"
        heads={[...['LINE', 'HS CODE', 'TAX', 'RATE', 'ESTIMATE', 'BROKER', 'CUSTOMS', 'PAID', 'VARIANCE', 'PAPER']]}
      >
        {f.lines.flatMap(l => l.taxes.map((t, i) => <TaxRow key={l.id + t.tax} l={l} t={t} first={i === 0} />))}
        <tr>
          <Td style={{ color: C.text, fontWeight: 600 }}>
            <Word>TOTAL</Word>
          </Td>
          <Td />
          <Td />
          <Td />
          <Money n={sums.estimate} bold />
          <Money n={sumOf(f.lines, 'broker')} bold />
          <Money n={sums.customs} bold />
          <Money n={sums.paid} bold />
          <Td />
          <Td />
        </tr>
      </Table>
      {f.tariff && (
        <div style={{ padding: '8px 14px', fontSize: 12, color: C.faint }}>
          <Word>Version of the tariff:</Word> <Value>{f.tariff}</Value>
        </div>
      )}
    </Card>
  )
}

function Payments({ f, m }: { f: File; m: Loaded }) {
  return (
    <Card title="PAYMENTS TO CUSTOMS">
      {f.payments.length === 0 ? (
        <Empty>No payment has its own receipt yet.</Empty>
      ) : (
        <Table heads={['DAY', 'CUSTOMS RECEIPT', 'AMOUNT', 'CURRENCY', 'BY', '']}>
          {f.payments.map(p => (
            <tr key={p.id} style={p.undone_why ? { opacity: 0.6 } : undefined}>
              <Td style={nowrap}>
                <Value>{p.on ?? '—'}</Value>
              </Td>
              <Td>
                <Value>{p.receipt}</Value>
              </Td>
              <Money n={p.amount} bold />
              <Td>
                <Value>{p.currency}</Value>
              </Td>
              <Td>
                <Value>{p.by ?? '—'}</Value>
              </Td>
              <Td>
                {p.undone_why ? (
                  <>
                    <Word>Taken back</Word> · <Typed>{p.undone_why}</Typed>
                  </>
                ) : (
                  m.home.may && <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.undoPay(p.id, note)} />
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

/** One declaration: its taxes, its payments, how its value is built and its versions */
export function FileView({ f, m }: { f: File; m: Loaded }) {
  return (
    <section aria-label={f.no ?? 'DECLARATION'}>
      <Figures f={f} m={m} />
      <Payments f={f} m={m} />
      <Values f={f} m={m} />
      <Versions f={f} />
    </section>
  )
}
