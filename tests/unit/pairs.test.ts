import { describe, expect, it } from 'vitest'
import { ANSWERS, needsSource, openPairs, REGIMES, type SharedExport } from '@/features/claims/lib/pairs'

describe('regimes that go together', () => {
  it('shows what somebody has to look at, the heaviest first, and leaves out what is allowed', () => {
    const pair = (answer: string) => ({ module_a: 'COO', module_b: answer, answer })
    const x = { pairs: ['COMPATIBLE', 'CONDITIONAL', 'REVIEW', 'EXCLUSIVE'].map(pair) } as SharedExport
    expect(openPairs(x).map(p => p.answer)).toEqual(['EXCLUSIVE', 'REVIEW', 'CONDITIONAL'])
  })
  it('asks for a legal source only for an answer in law', () => {
    expect(ANSWERS.map(a => a.value).filter(needsSource)).toEqual(['COMPATIBLE', 'CONDITIONAL', 'EXCLUSIVE'])
    expect(REGIMES).toHaveLength(8)
  })
})
