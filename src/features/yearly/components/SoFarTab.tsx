import { useCallback } from 'react'
import { PeriodFields, usePeriod } from '@/features/industrial/parts'
import { Empty } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint } from '@/shared/ui/register'
import * as data from '../data/yearly'
import type { Loaded } from '../hooks/useYearly'
import type { Line } from '../lib/yearly'
import { Lines } from './Lines'

/** The same comparison as in the yearly report, at any time and for any days: nothing is stored */
export function SoFarTab({ m }: { m: Loaded }) {
  const p = usePeriod<Line>(useCallback((from: string, to: string) => data.reconciled(m.db, from, to), [m.db]))
  return (
    <Card title="RECONCILIATION SO FAR">
      <PeriodFields p={p} />
      <div style={{ padding: '0 16px 12px' }}>
        <Hint>
          Each month counts with the figures that were accepted in that month. This is a look ahead: nothing is stored
          and nothing is owed.
        </Hint>
      </div>
      <NoAnswer why={p.rows ? p.why : ''} again={p.again} />
      {!p.rows ? (
        <Waiting why={p.why} again={p.again} />
      ) : p.rows.length ? (
        <Lines lines={p.rows} />
      ) : (
        <Empty>No production in these days.</Empty>
      )}
    </Card>
  )
}
