import { describe, expect, it } from 'vitest'
import { choiceMap, pickMap, qty, regimeLabel, ruleTr, shownLots } from '@/features/customs/lib/custody'

describe('custody screen rules', () => {
  it('reads variant choices as typed', () => {
    expect(choiceMap('size=XL, WIDTH = 150;note=a=b\n,=x,alone')).toEqual({ SIZE: 'XL', WIDTH: '150', NOTE: 'a=b' })
    expect(choiceMap('')).toEqual({})
  })
  it('reads hand-picked declarations per goods', () => {
    expect(pickMap('item=icd/1, icd/2; ITEM2=ICD/3')).toEqual({ ITEM: ['ICD/1', 'ICD/2'], ITEM2: ['ICD/3'] })
    expect(pickMap('nothing')).toBeNull()
  })
  it('shows lots with a balance, found by any of their texts', () => {
    const lots = [
      { item_code: 'A', lot_no: 'L-1', balance_qty: 5, declaration_ref: 'D-77' },
      { item_code: 'B', lot_no: 'L-2', balance_qty: 0, description: 'Cotton' },
    ]
    expect(shownLots(lots, true, '')).toEqual([lots[0]])
    expect(shownLots(lots, false, 'COTTON')).toEqual([lots[1]])
    expect(shownLots(lots, false, 'd-77')).toEqual([lots[0]])
  })
  it('writes amounts, regimes and treatments', () => {
    expect([qty(null), qty(''), qty(0), qty('1.23456')]).toEqual(['', '', '0', '1.235'])
    expect([regimeLabel('FREE_ZONE'), regimeLabel('OTHER'), regimeLabel(null)]).toEqual(['FREE ZONE', 'OTHER', ''])
    expect(regimeLabel('DOMESTIC')).toBe('MAINLAND')
    expect([ruleTr({ treatment: 'DEDUCT' }), ruleTr({ treatment: { DEDUCT: 1 } }), ruleTr()]).toEqual([
      'DEDUCT',
      '',
      '',
    ])
  })
})
