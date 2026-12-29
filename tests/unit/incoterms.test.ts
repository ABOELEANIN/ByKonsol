import { describe, expect, it } from 'vitest'
import { incotermOptions, inIncotermOrder } from '@/shared/lib/incotermOptions'
import { incotermLabel } from '@/shared/lib/incoterms'

describe('the list of Incoterms', () => {
  it('has the multimodal rules first, then the maritime ones, each with its name', () => {
    const list = incotermOptions()
    const of = (group: string) => list.filter(o => o.group === group).map(o => o.value)
    expect(of('MULTIMODAL')).toEqual(['EXW', 'FCS', 'FCC', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'])
    expect(of('MARITIME')).toEqual(['FAS', 'FOB', 'CFR', 'CIF'])
    expect(list).toHaveLength(12)
    expect(list[0].label).toBe('EXW · Ex Works')
    expect(list.every(o => o.label.startsWith(`${o.value} · `))).toBe(true)
  })

  it('takes the codes and names of Master Data, in the same sequence, an unknown code last', () => {
    const list = [
      { code: 'CIF', name: 'My CIF' },
      { code: 'NEW', name: 'New rule' },
      { code: 'DDP' },
      { code: 'EXW', name: '' },
    ]
    expect(inIncotermOrder(list).map(i => i.code)).toEqual(['EXW', 'DDP', 'CIF', 'NEW'])
    expect(incotermOptions(list)).toEqual([
      { value: 'EXW', label: 'EXW · Ex Works', group: 'MULTIMODAL' },
      { value: 'DDP', label: 'DDP · Delivered Duty Paid', group: 'MULTIMODAL' },
      { value: 'CIF', label: 'CIF · My CIF', group: 'MARITIME' },
      { value: 'NEW', label: 'NEW · New rule', group: undefined },
    ])
  })

  it('shows a code it does not know as it is, and nothing for none', () => {
    expect(incotermLabel('FOB')).toBe('FOB · Free On Board')
    expect(incotermLabel('XYZ')).toBe('XYZ')
    expect(incotermLabel(null)).toBe('')
  })
})
