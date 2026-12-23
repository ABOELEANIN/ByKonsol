import { describe, expect, it } from 'vitest'
import { fromItem, isMissingItem, markMissing, newItemOf, norm, type Hit } from '@/features/orders/lib/itemRules'

const hit = (p: Partial<Hit> = {}): Hit => ({
  ...{ item_code: 'FLOUR-1', description: 'Flour', description_ar: null, base_uom: 'KG', hs_code: null },
  ...{ type_code: 'RAW', status: 'ACTIVE', exact: true },
  ...p,
})
const uoms = [{ code: 'KGM' }, { code: 'PCS' }]
const line = { item_code: 'new flour*2', description_ar: 'دقيق', description_en: '', uom: '', hs_code: '' }

describe('the goods/service of an order line', () => {
  it('has a code in capitals, with - for a space and X for *', () => {
    expect(norm(' new flour*2 ')).toBe('NEW-FLOURX2')
  })
  it('fills in the line, with the unit that orders use', () => {
    expect(fromItem(hit(), uoms)).toEqual({ item_code: 'FLOUR-1', description_en: 'Flour', uom: 'KGM' })
    expect(fromItem(hit({ hs_code: '1101', description_ar: 'دقيق', base_uom: 'BOX' }), uoms)).toEqual({
      ...{ item_code: 'FLOUR-1', description_en: 'Flour', description_ar: 'دقيق', hs_code: '1101' },
    })
  })
  it('puts an Arabic name in the Arabic field', () => {
    expect(fromItem(hit({ description: 'دقيق' }), [])).toEqual({ item_code: 'FLOUR-1', description_ar: 'دقيق' })
  })
  it('is remembered as missing until it is found', () => {
    markMissing('no such', true)
    expect(isMissingItem('NO-SUCH')).toBe(true)
    markMissing('NO SUCH', false)
    expect(isMissingItem('no such')).toBe(false)
  })
  it('that is new starts from what the line has', () => {
    expect(newItemOf('PO', line)).toEqual({
      ...{ item_code: 'NEW-FLOURX2', description: 'دقيق', description_ar: 'دقيق' },
      ...{ type_code: 'UNSORTED', uom: 'PCS', hs_code: '' },
    })
    expect(newItemOf('SO', { ...line, description_en: 'Flour', uom: 'KGM' })).toMatchObject({
      ...{ type_code: 'FINISHED', description: 'Flour', uom: 'KGM' },
    })
  })
})
