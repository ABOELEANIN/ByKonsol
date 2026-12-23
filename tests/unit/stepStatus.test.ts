import { expect, it } from 'vitest'
import { statusText } from '@/features/work/lib/stepStatus'

it('says what happened to a step', () => {
  expect(statusText('COMPLETED', undefined, false)).toBe('Step marked completed')
  expect(statusText('IN_PROGRESS', undefined, true)).toBe('Status updated')
  expect(statusText('COMPLETED', 'YES', true)).toBe('Approved; the workflow moves on')
  expect(statusText('COMPLETED', 'NO', true)).toBe('Rejected; the workflow moves on')
  expect(statusText('COMPLETED', 'NO', false)).toBe('Answered NO; the workflow moves on')
})
