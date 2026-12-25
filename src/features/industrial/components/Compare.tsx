import { useCallback, useRef } from 'react'
import { PrintButton } from '@/features/documents/print'
import { downloadCsv } from '@/shared/lib/download'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Calculation } from '@/shared/ui/Calculation'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import * as data from '../data/ica'
import type { Home, Ica } from '../hooks/useIca'
import { usePeriod } from '../hooks/usePeriod'
import { compareFile, FLAGS, varianceSteps, type Compared } from '../lib/making'
import { Named, Num, PeriodFields } from './parts'
import { qty, type Kind } from '../lib/ica'

function Row({ c, kinds }: { c: Compared; kinds: Kind[] }) {
  return (
    <tr>
      <Named code={c.item_code} below={c.site_code} />
      <Named code={c.material} below={c.uom} />
      <Num n={c.standard} />
      <Num n={c.submitted} />
      <Num n={c.accepted} />
      <Num n={c.actual} />
      <Num n={c.operational_variance} bad={(c.operational_variance ?? 0) > 0} />
      <Num n={c.settlement_variance} bad={(c.settlement_variance ?? 0) > 0} />
      <Td>
        {c.flags.map(x => (
          <div key={x} style={{ marginBottom: 4 }}>
            <Badge color={C.red}>{FLAGS[x] ?? x}</Badge>
          </div>
        ))}
        {c.kinds.map(k => (
          <div key={k.code} style={{ ...nowrap, fontSize: 12 }}>
            <Word>{kinds.find(x => x.code === k.code)?.name ?? k.code}</Word>{' '}
            <Value>
              {qty(k.accepted)} / {qty(k.actual)}
            </Value>
          </div>
        ))}
      </Td>
      <Td>
        <Calculation steps={varianceSteps(c)} />
      </Td>
    </tr>
  )
}

/** Standard, submitted, accepted and actual of the orders finished in a period, each variance on its own */
export function Compare({ m, home, flash }: { m: Ica; home: Home; flash: (msg: string, ok?: boolean) => void }) {
  const area = useRef<HTMLDivElement>(null)
  const p = usePeriod<Compared>(useCallback((from: string, to: string) => data.compare(m.db, from, to), [m.db]))
  return (
    <div ref={area}>
      <Card
        title="STANDARD, SUBMITTED, ACCEPTED AND ACTUAL"
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            <PrintButton area={area} title="Consumption compared" flash={flash} orient="landscape" />
            <Btn
              small
              variant="ghost"
              disabled={!p.rows?.length}
              onClick={() => void downloadCsv(`consumption-${p.from}-${p.to}`, compareFile(p.rows ?? []))}
            >
              DOWNLOAD
            </Btn>
          </div>
        }
      >
        <PeriodFields p={p} />
        <div style={{ padding: '0 16px 12px' }}>
          <Hint>
            For the orders finished in these days. For customs only the losses that the authority accepts are compared.
            In the last column: accepted / actual of each kind of loss.
          </Hint>
        </div>
        <NoAnswer why={p.rows ? p.why : ''} again={p.again} />
        {!p.rows ? (
          <Waiting why={p.why} again={p.again} />
        ) : p.rows.length === 0 ? (
          <Empty>No order was finished in these days.</Empty>
        ) : (
          <Table
            list="consumption-compared"
            ownFile
            heads={[
              ...['PRODUCT', 'MATERIAL', 'STANDARD', 'SUBMITTED', 'ACCEPTED', 'ACTUAL'],
              ...['ACTUAL − STANDARD', 'FOR CUSTOMS: ACTUAL − ACCEPTED', 'TO CHECK', ''],
            ]}
          >
            {p.rows.map(c => (
              <Row key={`${c.item_code}|${c.site_code}|${c.material}`} c={c} kinds={home.kinds} />
            ))}
          </Table>
        )}
      </Card>
    </div>
  )
}
