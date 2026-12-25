import { ALL_REGIMES, Money } from '@/features/obligations/parts'
import { labelIn, Named } from '@/features/industrial/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useSettlements'
import { newSettlement } from '../lib/forms'
import type { Settlement } from '../lib/settlements'
import { openTotal, sumOf, sumsByCurrency } from '../lib/steps'
import { States } from './parts'

function Totals({ list }: { list: Settlement[] }) {
  if (!list.length) return null
  return (
    <>
      <Card title="TOTAL">
        <Table
          heads={[
            ...[
              'CURRENCY',
              'DUTY THAT IS DUE',
              'ADDITIONAL MONTHLY CHARGE',
              'VAT ON THE MONTHLY CHARGE',
              'OTHER AMOUNTS',
            ],
            ...['TOTAL', 'STILL OPEN', 'AMOUNT UNKNOWN'],
          ]}
        >
          {sumsByCurrency(list).map(t => (
            <tr key={t.currency}>
              <Td style={{ color: C.text }}>
                <Value>{t.currency}</Value>
              </Td>
              <Money n={t.duty} />
              <Money n={t.charge} />
              <Money n={t.vat} />
              <Money n={t.other} />
              <Money n={t.total} />
              <Money n={t.open} color={t.open ? C.amber : undefined} />
              <Td>
                <Value>{t.unknown || ''}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      <div style={{ height: 14 }} />
    </>
  )
}

function Row({ m, s }: { m: Loaded; s: Settlement }) {
  return (
    <tr style={{ opacity: s.internal === 'WITHDRAWN' ? 0.6 : 1 }}>
      <Named code={s.settlement_no} below={s.year} />
      <Td style={nowrap}>
        <Value>
          {s.declaration_no ?? '—'} / {s.line_no}
        </Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{s.registered_on}</Value>
        </div>
      </Td>
      <Td>
        <Word>{labelIn(ALL_REGIMES, s.regime)}</Word>
      </Td>
      <Money n={sumOf(s, 'DUTY_PRINCIPAL_DUE')?.amount ?? null} />
      <Money n={sumOf(s, 'ADDITIONAL_CUSTOMS_CHARGE')?.amount ?? null} />
      <Money n={sumOf(s, 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE')?.amount ?? null} />
      <Money n={openTotal(s)} />
      <Td>
        <Value>{s.currency}</Value>
      </Td>
      <Td>
        <States s={s} />
      </Td>
      <Td>
        <Btn small variant="ghost" onClick={() => m.show(s.id)}>
          SHOW
        </Btn>
      </Td>
    </tr>
  )
}

/** Every settlement: one import line each, with its own first day and its own amounts */
export function SettlementsList({ m }: { m: Loaded }) {
  const { settlements } = m.home
  return (
    <>
      <Totals list={settlements} />
      <Card
        title="SETTLEMENTS"
        right={
          <Btn small onClick={() => m.form.open(newSettlement())}>
            + NEW SETTLEMENT
          </Btn>
        }
      >
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            Only the duty that has to be settled bears the monthly charge, from the day its own import declaration was
            registered. The charge and the VAT on it are amounts of their own. Until customs has assessed them they are
            a calculation, not a debt.
          </Hint>
        </div>
        {!settlements.length ? (
          <Empty>No settlements yet.</Empty>
        ) : (
          <Table
            list="settlements"
            heads={[
              ...['NUMBER', 'DECLARATION', 'REGIME', 'DUTY THAT IS DUE', 'ADDITIONAL MONTHLY CHARGE'],
              ...['VAT ON THE MONTHLY CHARGE', 'STILL OPEN', 'CURRENCY', 'STATUS', ''],
            ]}
          >
            {settlements.map(s => (
              <Row key={s.id} m={m} s={s} />
            ))}
          </Table>
        )}
      </Card>
    </>
  )
}
