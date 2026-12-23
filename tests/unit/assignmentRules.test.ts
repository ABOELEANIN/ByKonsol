import { describe, expect, it } from 'vitest'
import {
  assignmentChoices,
  assignmentLabel,
  choiceOf,
  offeredFunctions,
  type Assign,
  type Dept,
} from '@/features/flows/lib/assignmentRules'

const NAMES = { f1: 'Outbound', f2: 'Inbound' }
const person = (department_id: string, function_ids: string[] | null, removed_at: string | null = null) => ({
  department_id,
  users: { function_ids, removed_at },
})
const OWN: Dept = { id: 'd1', name: 'Logistics', organization_id: 'nile' }
const EXTERNAL: Dept = { id: 'd2', name: 'Bookings', organization_id: 'delta' }
const COMPANIES = { nile: 'Nile Foods', delta: 'Delta Steel' }
const given = (department_id: string, function_id: string | null = null): Assign => ({
  id: 'a',
  step_id: 's',
  department_id,
  function_id,
})

describe('step assignment', () => {
  it('offers each function that people of the department hold once, by name', () => {
    const members = [person('d1', ['f1', 'f2']), person('d1', ['f1']), person('d2', ['f1'])]
    expect(offeredFunctions(NAMES, members)).toEqual([
      { id: 'f2', name: 'Inbound', department_id: 'd1' },
      { id: 'f1', name: 'Outbound', department_id: 'd1' },
      { id: 'f1', name: 'Outbound', department_id: 'd2' },
    ])
  })

  it('offers nothing of people who left, without functions, or with an unknown one', () => {
    const members = [person('d1', ['f1'], '2026-01-01'), person('d1', null), person('d1', ['gone'])]
    expect(offeredFunctions(NAMES, [...members, { department_id: 'd1', users: null }])).toEqual([])
  })

  it('lists the own departments first, then the external organizations', () => {
    const fns = [{ id: 'f1', name: 'Outbound', department_id: 'd1' }]
    expect(assignmentChoices('nile', [EXTERNAL, OWN], fns, COMPANIES)).toEqual([
      { value: 'd1', label: 'Logistics — whole department', group: 'INTERNAL — Nile Foods' },
      { value: 'd1|f1', label: 'Logistics › Outbound', group: 'INTERNAL — Nile Foods' },
      { value: 'd2', label: 'Bookings', group: 'EXTERNAL — Delta Steel' },
    ])
    expect(assignmentChoices('nile', [EXTERNAL], [], {})[0].group).toBe('EXTERNAL — External organization')
  })

  it('names an assignment as the choice it was made with', () => {
    expect([choiceOf(given('d1')), choiceOf(given('d1', 'f1'))]).toEqual(['d1', 'd1|f1'])
    const label = (a: Assign, d?: Dept) => assignmentLabel(a, d, 'nile', COMPANIES, NAMES)
    expect(label(given('d1'), OWN)).toBe('Logistics')
    expect(label(given('d1', 'f1'), OWN)).toBe('Logistics › Outbound')
    expect(label(given('d2'), EXTERNAL)).toBe('Delta Steel · Bookings')
    expect(label(given('d9'))).toBe('Department')
  })
})
