import { describe, expect, it } from 'vitest'
import { orgGroups, reportingTree, type ReportNode } from '@/features/company/lib/orgTree'

const depts = [{ id: 'd1' }, { id: 'd2' }]
const fn = (id: string, department_id: string | null) => ({ id, department_id })
type P = { id: string; full_name: string; manager_id: string | null }
const person = (id: string, manager_id: string | null = null): P => ({ id, full_name: id.toUpperCase(), manager_id })
const shape = (nodes: ReportNode<P>[]): string =>
  nodes.map(n => n.person.id + (n.reports.length ? `(${shape(n.reports)})` : '')).join(' ')

describe('the organisation in groups', () => {
  it('puts each function under its department, in the order of the departments', () => {
    const groups = orgGroups(depts, [fn('a', 'd2'), fn('b', 'd1'), fn('c', 'd2')], 0, 'none')
    expect(groups.map(g => [g.key, g.items.map(f => f.id).join('')])).toEqual([
      ['d1', 'b'],
      ['d2', 'ac'],
    ])
  })
  it('keeps functions without a department, or of one that is gone, in a last group', () => {
    const last = orgGroups(depts, [fn('a', null), fn('b', 'old')], 0, 'none').at(-1)
    expect(last).toEqual({ dept: null, key: 'none', items: [fn('a', null), fn('b', 'old')] })
  })
  it('shows the last group for people without a place too', () => {
    expect(orgGroups(depts, [], 1, 'none')).toHaveLength(3)
    expect(orgGroups(depts, [], 0, 'none')).toHaveLength(2)
  })
})

describe('who reports to whom', () => {
  it('goes down through every level, by name', () => {
    expect(shape(reportingTree([person('c', 'a'), person('b', 'a'), person('a'), person('d', 'b')]))).toBe('a(b(d) c)')
  })
  it('puts a person whose manager is not in the list at the top', () => {
    expect(shape(reportingTree([person('b', 'gone'), person('a')]))).toBe('a b')
  })
  it('does not go round in circles', () => {
    expect(shape(reportingTree([person('a', 'b'), person('b', 'a'), person('c')]))).toBe('c')
    expect(shape(reportingTree([person('a', 'a')]))).toBe('')
  })
  it('leaves the list it was given as it was', () => {
    const list = [person('b'), person('a')]
    reportingTree(list)
    expect(list.map(p => p.id)).toEqual(['b', 'a'])
  })
})
