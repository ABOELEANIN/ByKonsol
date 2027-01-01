// CUSTOMS RULES (docs/adr/0089): which version counts, who may do what with it, and the form of a rule.
import { describe, expect, it } from 'vitest'
import * as rules from '@/features/rules/lib/rules'

const version = (more: Partial<rules.Version> = {}): rules.Version => ({
  ...{ id: 'v1', version: 1, name: 'Telecom goods', status: 'DRAFT', direction: 'IMPORT', sides: null, regimes: null },
  ...{ activities: null, purposes: ['IP01'], routes: null, hs_codes: ['8517', '85'], origins: null, documents: null },
  ...{ result: 'APPROVAL', source_code: 'LAW-1', law_id: null, effective_from: '2026-01-01', effective_to: null },
  ...{ counts: false, mine: false, own_approval: false, written: '2026-01-01', writer: 'A', approved: null },
  ...{ approver: null, retired_why: null, review: false, source_ok: true, condition: null, authority: 'NTRA' },
  ...{ guarantee: null, calculation: null, deadline_count: 6, deadline_unit: 'MONTH', deadline_from: null },
  ...{ article: null },
  ...more,
})
const rule = (...versions: rules.Version[]): rules.Rule => ({ id: 'r1', no: 'OWN-IMP-0001', shared: false, versions })
const home = (more: Partial<rules.Home> = {}): rules.Home => ({
  ...{ may_write: true, may_approve: true, may_share: false, rules: [], routes: [], steps: [], laws: [] },
  ...{ authorities: [{ code: 'NTRA', name: 'Telecom authority' }], regimes: [], activities: [] },
  sources: [{ code: 'LAW-1', regulation: 'Customs Law', article: null, status: 'VERIFIED' }],
  ...more,
})
const actions = (v: rules.Version, shared: boolean, h: rules.Home) => rules.stepsOf(v, shared, h).map(s => s.action)

describe('the versions of a rule', () => {
  const old = version({ id: 'old', status: 'APPROVED', counts: true })
  it('shows the version that counts, and says that a newer one waits', () => {
    const next = version({ id: 'new', version: 2 })
    expect(rules.currentOf(rule(next, old))).toBe(old)
    expect(rules.nextOf(rule(next, old))).toBe(next)
  })
  it('shows the newest one when none counts, and forgets an ended one', () => {
    expect(rules.currentOf(rule(version(), version({ id: 'x' }))).id).toBe('v1')
    expect(rules.nextOf(rule(version()))).toBeUndefined()
    expect(rules.nextOf(rule(version({ status: 'RETIRED' }), old))).toBeUndefined()
  })
  it('names the status', () => {
    expect(rules.statusOf(version({ status: 'RETIRED' }))).toBe('Ended')
    expect(rules.statusOf(version({ own_approval: true }))).toBe('Approved by our organization')
  })
})

describe('what a person can do with a version', () => {
  it('lets another person review and approve, never the writer', () => {
    expect(actions(version(), false, home())).toEqual(['REVIEWED', 'APPROVED'])
    expect(actions(version({ mine: true }), false, home())).toEqual([])
    expect(actions(version({ mine: true, status: 'REVIEWED' }), false, home())).toEqual(['DRAFT'])
    expect(actions(version(), false, home({ may_approve: false }))).toEqual(['REVIEWED'])
    expect(actions(version({ status: 'APPROVED' }), false, home())).toEqual([])
  })
  it('lets the Super Admin approve an own rule', () => {
    expect(actions(version({ mine: true }), true, home({ may_share: true }))).toEqual(['REVIEWED', 'APPROVED'])
  })
  it('lets an organization approve a rule for all for itself only, and take that back', () => {
    expect(rules.stepsOf(version(), true, home())).toEqual([
      { action: 'APPROVED', label: 'APPROVE FOR OUR ORGANIZATION' },
    ])
    expect(actions(version({ own_approval: true }), true, home())).toEqual([])
    expect(rules.mayEnd(version(), true, home())).toBe(false)
    expect(rules.mayEnd(version({ own_approval: true }), true, home())).toBe(true)
    expect(rules.mayEnd(version(), false, home())).toBe(true)
    expect(rules.mayEnd(version({ status: 'RETIRED' }), false, home())).toBe(false)
    expect(rules.mayEnd(version(), false, home({ may_approve: false }))).toBe(false)
  })
})

describe('the form of a rule', () => {
  it('reads lists however they are typed', () => {
    expect(rules.listOf(' 85, 8517;090121\n')).toEqual(['85', '8517', '090121'])
    expect(rules.listOf(undefined)).toEqual([])
    expect(rules.toggled('IP01', 'IP02')).toBe('IP01,IP02')
    expect(rules.toggled('IP01,IP02', 'IP01')).toBe('IP02')
  })
  it('opens the newest version and saves the same content', () => {
    const form = rules.ruleForm(rule(version()))
    expect(form).toMatchObject({ rule: 'r1', shared: 'false', hs_codes: '8517,85', deadline_count: '6', article: '' })
    expect(rules.ruleToSave(form)).toMatchObject({
      shared: false,
      hs_codes: ['8517', '85'],
      purposes: ['IP01'],
      sides: [],
    })
    expect(rules.ruleForm()).toMatchObject({ rule: '', shared: 'false', name: '', routes: '' })
  })
  it('offers the purposes and routes of the direction', () => {
    expect(rules.purposesFor('IMPORT', ['IP01', 'EP01'])).toEqual(['IP01'])
    expect(rules.purposesFor('TRANSIT', ['IP01', 'EP01'])).toEqual([])
    expect(rules.purposesFor('', ['IP01', 'EP01'])).toEqual(['IP01', 'EP01'])
    expect(rules.routesFor('STORAGE', ['IM01', 'ST01'])).toEqual(['ST01'])
    expect(rules.routesFor('', ['IM01', 'ST01'])).toEqual(['IM01', 'ST01'])
  })
  it('asks for the authority, the unit and the law only when they fit', () => {
    const shown = (v: Record<string, string>) =>
      rules
        .mainFields(home())
        .filter(f => !f.when || f.when(v))
        .map(f => f.key)
    expect(shown({ result: 'APPROVAL' })).toContain('authority')
    expect(shown({ result: 'ELIGIBLE' })).not.toContain('authority')
    expect(shown({ deadline_count: '6' })).toContain('deadline_unit')
    expect(shown({})).not.toContain('deadline_from')
    expect(rules.legalFields(home()).map(f => f.key)).not.toContain('law_id')
    expect(rules.legalFields(home({ laws: [{ id: 'L', title: 'Decree' }] })).map(f => f.key)).toContain('law_id')
  })
})
