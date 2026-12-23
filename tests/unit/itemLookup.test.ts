// @vitest-environment jsdom
// Is the typed goods/service code in the list? (src/features/orders/hooks/useItemLookup.ts)
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { useItemLookup } from '@/features/orders/hooks/useItemLookup'
import { isMissingItem } from '@/features/orders/lib/itemRules'
import { searchItems } from '@/features/orders/data/items'
import { screenOf } from './support/hook'

vi.mock('@/features/orders/data/items')
const db = {} as Db
const answer = (value: object) => vi.mocked(searchItems).mockReturnValue(Promise.resolve(value) as never)
const typed = async (code: string) => {
  const screen = await screenOf(() => useItemLookup(db, 'c1', code))
  await screen.does(() => vi.advanceTimersByTimeAsync(300))
  return screen
}
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('finds the code, and says when it is not in the list', async () => {
  answer({ data: [{ item_code: 'SHIRT-1' }], error: null })
  const s = await typed('shirt 1')
  expect(s.now.is.state).toBe('linked')
  await s.leave()
  const other = await typed('SHIRT')
  expect(other.now.is.state).toBe('missing')
  expect(other.now.is.hits).toHaveLength(1)
  expect(isMissingItem('SHIRT')).toBe(true)
  await other.leave()
  expect(isMissingItem('SHIRT')).toBe(false)
})

it('a search that failed does not make a code missing', async () => {
  answer({ data: null, error: { message: 'lost' } })
  const s = await typed('SHIRT-1')
  expect(s.now.is.state).toBe('')
  expect(isMissingItem('SHIRT-1')).toBe(false)
})
