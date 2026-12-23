import { describe, expect, it } from 'vitest'
import { accountsOf, listShown, moveReady, moveToPost } from '@/features/items/lib/setupRules'

describe('the price list shown', () => {
  const lists = [
    { code: 'A', is_default: false },
    { code: 'B', is_default: true },
    { code: 'C', is_default: false },
  ]
  it('is the chosen one', () => expect(listShown(lists, 'C')?.code).toBe('C'))
  it('is the default one without a choice, or when the chosen one was removed', () => {
    expect(listShown(lists, '')?.code).toBe('B')
    expect(listShown(lists, 'GONE')?.code).toBe('B')
  })
  it('is the first one when there is no default', () => {
    expect(listShown([lists[0], lists[2]], 'B')?.code).toBe('A')
    expect(listShown([], 'B')).toBeUndefined()
  })
})

describe('a stock move', () => {
  const move = { move_type: 'RECEIPT', item_code: 'G', qty: '5', site_code: 'MAIN', to_site: '', unit_cost: '3' }
  it('needs a good and a quantity', () => {
    expect(moveReady(move)).toBe(true)
    expect(moveReady({ ...move, item_code: '' })).toBe(false)
    for (const qty of ['', '0', '0.00']) expect(moveReady({ ...move, qty })).toBe(false)
    expect(moveReady({ ...move, move_type: 'ADJUST', qty: '-2' })).toBe(true)
  })
  it('between sites needs another site', () => {
    const transfer = { ...move, move_type: 'TRANSFER' }
    expect(moveReady(transfer)).toBe(false)
    expect(moveReady({ ...transfer, to_site: 'MAIN' })).toBe(false)
    expect(moveReady({ ...transfer, to_site: 'PORT' })).toBe(true)
  })
  it('is sent without the cost or the site of another kind of move', () => {
    expect(moveToPost({ ...move, to_site: 'PORT' })).toEqual(move)
    expect(moveToPost({ ...move, move_type: 'ISSUE' }).unit_cost).toBe('')
    expect(moveToPost({ ...move, move_type: 'TRANSFER', to_site: 'PORT' })).toMatchObject({
      unit_cost: '',
      to_site: 'PORT',
    })
  })
})

it('the accounts of a type: typed before saved, and an emptied one stays empty', () => {
  expect(
    accountsOf({ inventory_account: '1200', cogs_account: '5000', revenue_account: null }, { cogs_account: '' }),
  ).toEqual({
    inventory_account: '1200',
    cogs_account: '',
    revenue_account: '',
    expense_account: '',
  })
})
