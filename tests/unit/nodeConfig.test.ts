import { describe, expect, it } from 'vitest'
import { savedConfig } from '@/features/flows/lib/nodeConfig'

// What a person left open can be absent: the same looseness as in the saved data.
const conf = (kind: string, cfg: object, name = '') => {
  const { conf, problem } = savedConfig(kind as Parameters<typeof savedConfig>[0], { ...cfg }, name)
  return problem ?? conf
}

describe('the settings of a workflow box as they are saved', () => {
  it('asks the name of a decision as its question, and only there', () => {
    expect(conf('DECISION', {}, ' Is it paid? ')).toEqual({ question: 'Is it paid?' })
    expect(conf('TASK', {}, 'Pay')).toEqual({})
  })

  it('makes a list of the addresses of an e-mail', () => {
    expect(conf('EMAIL', { to: ' a@example.com, ,b@example.com ' })).toEqual({ to: ['a@example.com', 'b@example.com'] })
    expect(conf('EMAIL', { to: ['a@example.com ', ''] })).toEqual({ to: ['a@example.com'] })
    expect(conf('EMAIL', {})).toEqual({ to: [] })
    expect(conf('NOTIFY', { to: 'a, b' })).toEqual({ to: 'a, b' })
  })

  it('reads the headers of an outside tool, and says when they are wrong', () => {
    expect(conf('WEBHOOK', { headers: '{"X-Key": "1"}' })).toEqual({ headers: { 'X-Key': '1' } })
    expect(conf('WEBHOOK', { headers: '  ' })).toEqual({ headers: {} })
    expect(conf('WEBHOOK', {})).toEqual({ headers: {} })
    expect(conf('WEBHOOK', { headers: 'X-Key: 1' })).toMatch(/^Headers must be valid JSON/)
    expect(conf('WAIT', { headers: '', amount: 2 })).toEqual({ amount: 2 })
  })

  it('reads the example of the starting data, and says when it is wrong', () => {
    expect(conf('START', { sample: '{"reference": "A"}' })).toEqual({ sample: { reference: 'A' } })
    expect(conf('START', { sample: '  ' })).toEqual({ sample: undefined })
    expect(conf('START', { sample: { reference: 'A' } })).toEqual({ sample: { reference: 'A' } })
    expect(conf('START', { sample: 'reference' })).toBe('Sample data must be valid JSON')
    expect(conf('TASK', { sample: 'reference' })).toEqual({ sample: 'reference' })
  })

  it('leaves out rules that name no field', () => {
    const whole = { step_id: 's', field_key: 'boxes', op: '=', value: '1' }
    const rules = [whole, { ...whole, field_key: '' }, { ...whole, step_id: '' }]
    expect(conf('CONDITION', { rules })).toEqual({ rules: [whole] })
    expect(conf('CONDITION', {})).toEqual({ rules: [] })
    expect(conf('WAIT', { rules })).toEqual({ rules })
  })

  it.each([
    ['My - Result!', 'my_result'],
    ['  __a-b__ ', 'a_b'],
    ['x2', 'x2'],
    ['', 'result'],
    ['***', 'result'],
  ])('names the result %j as %s', (typed, saved) => {
    expect(conf('AI_WRITE', { out_key: typed })).toEqual({ out_key: saved })
  })

  it('leaves out categories without a name', () => {
    const categories = [{ name: ' Billing ', description: 'About money' }, { name: ' ' }, {}]
    expect(conf('AI_ROUTER', { categories })).toEqual({ categories: [{ name: 'Billing', description: 'About money' }] })
    expect(conf('AI_ROUTER', {})).toEqual({ categories: [] })
  })

  it('leaves out fields without a key, and writes a key in one form', () => {
    const fields = [{ key: ' Invoice - No ', label: 'Invoice' }, { key: ' ', label: 'Empty' }, {}]
    expect(conf('AI_EXTRACT', { fields })).toEqual({ fields: [{ key: 'invoice_no', label: 'Invoice' }] })
    expect(conf('AI_EXTRACT', {})).toEqual({ fields: [] })
  })

  it('refuses keys without a Latin letter or a number: they would all become one', () => {
    expect(conf('AI_EXTRACT', { fields: [{ key: 'رقم' }, { key: 'مورد' }] })).toMatch(/^Write the key of each field/)
  })

  it('makes a list of the blocked words, and keeps the other checks', () => {
    expect(conf('AI_GUARD', { checks: { words: 'free, , now ', tone: false } })).toEqual({
      checks: { words: ['free', 'now'], tone: false },
    })
    expect(conf('AI_GUARD', { checks: { words: ['free'] } })).toEqual({ checks: { words: ['free'] } })
    expect(conf('AI_GUARD', {})).toEqual({})
    expect(conf('AI_WRITE', { checks: { words: 'a, b' } })).toEqual({ checks: { words: 'a, b' } })
  })

  it('does not change what the person is still typing', () => {
    const cfg = { to: 'a, b', headers: '' }
    savedConfig('EMAIL', cfg, '')
    expect(cfg).toEqual({ to: 'a, b', headers: '' })
  })
})
