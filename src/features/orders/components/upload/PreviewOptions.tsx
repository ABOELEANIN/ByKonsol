'use client'
import { C, exo } from '@/shared/ui/kit'
import { isReady, type Preview } from '../../lib/importRules'
import type { OrdersM } from '../useOrders'

/** How many orders are ready, and what happens to an order that is already in the portal */
export function PreviewOptions({ m, preview }: { m: OrdersM; preview: Preview }) {
  const { onExisting, setOnExisting, onlyProblems, setOnlyProblems } = m
  const ready = preview.orders.filter(isReady).length
  return (
    <div
      style={{
        display: 'flex',
        gap: 16,
        flexWrap: 'wrap',
        alignItems: 'center',
        fontFamily: exo,
        fontSize: 13,
        color: C.sec,
      }}
    >
      <span>
        {ready.toLocaleString()} ready · {(preview.orders.length - ready).toLocaleString()} with a problem (skipped)
      </span>
      <span style={{ flex: 1 }} />
      <span>If an order is already in the portal:</span>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
        <input type="radio" name="onexisting" checked={onExisting === 'skip'} onChange={() => setOnExisting('skip')} />{' '}
        Skip it
      </label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
        <input
          type="radio"
          name="onexisting"
          checked={onExisting === 'update'}
          onChange={() => setOnExisting('update')}
        />{' '}
        Update it from the file
      </label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
        <input type="checkbox" checked={onlyProblems} onChange={e => setOnlyProblems(e.target.checked)} /> Show only
        problems
      </label>
    </div>
  )
}
