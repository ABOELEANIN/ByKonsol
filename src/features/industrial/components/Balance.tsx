import { useCallback, useRef, useState } from 'react'
import { PrintButton } from '@/features/documents/print'
import { useT } from '@/infra/i18n/client'
import { regimeLabel } from '@/shared/lib/customsRegime'
import { downloadCsv } from '@/shared/lib/download'
import { Btn, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, nowrap, Table, Value } from '@/shared/ui/register'
import * as data from '../data/ica'
import type { Ica } from '../hooks/useIca'
import { usePeriod } from '../hooks/usePeriod'
import { labelIn } from '../lib/ica'
import { GROUPS, MASS, massFile, type Mass } from '../lib/making'
import { ChoiceField, Named, Num, PeriodFields } from './parts'

/** Where the material went: what came in must be found again in the product, in work, in scrap or in a loss */
export function Balance({ m, flash }: { m: Ica; flash: (msg: string, ok?: boolean) => void }) {
  const area = useRef<HTMLDivElement>(null)
  const t = useT()
  const [by, setBy] = useState('ORDER')
  const p = usePeriod<Mass>(useCallback((from: string, to: string) => data.balance(m.db, from, to, by), [m.db, by]))
  const group = labelIn(GROUPS, by)
  const rows = p.rows && by === 'REGIME' ? p.rows.map(x => ({ ...x, key: x.key && t(regimeLabel(x.key)) })) : p.rows
  return (
    <div ref={area}>
      <Card
        title="MASS BALANCE"
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            <PrintButton area={area} title="Mass balance" flash={flash} orient="landscape" />
            <Btn
              small
              variant="ghost"
              disabled={!rows?.length}
              onClick={() => void downloadCsv(`mass-balance-${p.from}-${p.to}`, massFile(rows ?? [], group))}
            >
              DOWNLOAD
            </Btn>
          </div>
        }
      >
        <PeriodFields p={p}>
          <ChoiceField label="GROUPED BY" value={by} set={setBy} options={GROUPS} />
        </PeriodFields>
        <div style={{ padding: '0 16px 12px' }}>
          <Hint>
            What came into work, less what is in the product, still in work, scrap, waste, losses, by-products and
            returns, leaves what nobody can explain. That should be 0. Each material keeps its own unit.
          </Hint>
        </div>
        <NoAnswer why={p.rows ? p.why : ''} again={p.again} />
        {!rows ? (
          <Waiting why={p.why} again={p.again} />
        ) : rows.length === 0 ? (
          <Empty>No movements in these days.</Empty>
        ) : (
          <Table list="mass-balance" ownFile heads={[group.toUpperCase(), 'MATERIAL', ...MASS.map(([head]) => head)]}>
            {rows.map((x, i) => (
              <tr key={i}>
                <Td style={nowrap}>
                  <Value>{x.key ?? '—'}</Value>
                </Td>
                <Named code={x.item_code} below={x.uom} />
                {MASS.map(([head, of]) => (
                  <Num key={head} n={of(x)} bad={head === 'NOT EXPLAINED' && !!of(x)} />
                ))}
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  )
}
