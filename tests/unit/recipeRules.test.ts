import { describe, expect, it } from 'vitest'
import { blankLine, num, recipePayload, recipeProblem, totalLoss, type Line } from '@/features/items/lib/recipeRules'

const head = {
  item_code: 'CAKE',
  base_qty: '10',
  alternative: '1',
  effective_from: '2026-12-01',
  effective_to: '',
  note: 'n',
}
const line = (o: Partial<Line>): Line => ({ ...blankLine(), component_code: 'DATES', qty: '2', ...o })
const loss = (...l: [string, string][]) => l.map(([loss_class, loss_pct]) => ({ loss_class, loss_pct }))

describe('what a bill of material must look like', () => {
  it('reads numbers and takes an unreadable text as 0', () => {
    expect([num('2.5'), num(''), num('abc'), num(undefined), num(Infinity)]).toEqual([2.5, 0, 0, 0, 0])
  })
  it('adds the losses of a line up', () => {
    expect(totalLoss(line({ losses: loss(['EVAPORATE', '2.5'], ['REUSABLE', '3'], ['SALEABLE', '']) }))).toBe(5.5)
    expect(totalLoss(blankLine())).toBe(0)
  })
  it('is right with a quantity and losses under 100 %', () => {
    expect(recipeProblem(head, [line({ losses: loss(['EVAPORATE', '60'], ['REUSABLE', '39.9']) })])).toBeNull()
  })
  it.each<[string, string, Line[]]>([
    ['no goods made', 'Pick the goods this bill of material makes', [line({})]],
    ['no line', 'Add at least one line', [blankLine(), line({ component_code: '  ' })]],
    ['no quantity', 'DATES: qty must be above 0', [line({ qty: '0' })]],
    ['a quantity under 0', 'DATES: qty must be above 0', [line({ qty: '-1' })]],
    [
      'a loss of all of it',
      'DATES: the losses must add up to less than 100 %',
      [line({ losses: loss(['EVAPORATE', '60'], ['REUSABLE', '40']) })],
    ],
    ['a loss without a class', 'DATES: every loss needs a class', [line({ losses: loss(['', '5']) })]],
    [
      'the same class twice',
      'DATES: each loss class only once per line',
      [line({ losses: loss(['REUSABLE', '5'], ['REUSABLE', '6']) })],
    ],
    [
      'a mistake in the second line',
      'DATES: qty must be above 0',
      [line({ component_code: 'FLOUR' }), line({ qty: '' })],
    ],
  ])('refuses %s', (_, problem, lines) => {
    expect(recipeProblem(problem.startsWith('Pick') ? { item_code: ' ' } : head, lines)).toBe(problem)
  })
  it('allows a loss of 0 % without a class', () => {
    expect(recipeProblem(head, [line({ losses: loss(['', '']) })])).toBeNull()
  })
  it('sends no empty line and no loss of 0 %, and an empty end date as nothing', () => {
    const lines = [
      line({ losses: loss(['EVAPORATE', '5'], ['REUSABLE', '0']), alt_group: 'A', alt_priority: '2' }),
      blankLine(),
    ]
    expect(recipePayload(7, head, lines)).toEqual({
      recipe_id: 7,
      item_code: 'CAKE',
      base_qty: '10',
      alternative: '1',
      effective_from: '2026-12-01',
      effective_to: null,
      note: 'n',
      lines: [
        {
          component_code: 'DATES',
          qty: '2',
          qty_basis: 'VARIABLE',
          losses: [{ loss_class: 'EVAPORATE', loss_pct: '5' }],
          alt_group: 'A',
          alt_priority: '2',
        },
      ],
    })
    expect(recipePayload(null, { ...head, effective_to: '2027-01-01' }, []).effective_to).toBe('2027-01-01')
  })
})
