import { describe, expect, it } from 'vitest'
import { missingIn, toSave } from '@/features/partners/lib/partnerRows'
import { unread } from '@/shared/lib/answers'

describe('rows of an external organization at a customer', () => {
  it('asks for what is missing, one thing at a time', () => {
    expect(missingIn('PRB', {})).toBe('Type the branch name')
    expect(missingIn('PRB', { BRN_NAME: 'Port' })).toBe('Choose a UN/LOCODE or a location for this site')
    expect(missingIn('PRB', { BRN_NAME: 'Port', UNL_CODE: 'EGPSD' })).toBe('')
    expect(missingIn('PRB', { BRN_NAME: 'Port', LOC_CODE: 'GATE' })).toBe('')
    expect(missingIn('PDP', { PDP_NAME: 'Export' })).toBe('Choose the branch')
    expect(missingIn('PDP', { BRN_CODE: 'B' })).toBe('Type the department name')
    expect(missingIn('PUS', { BRN_CODE: 'B' })).toBe('Type the full name')
    expect(missingIn('PUS', { BRN_CODE: 'B', FULL_NAME: 'Mona' })).toBe('')
  })
  it('saves the name of the chosen branch and nothing empty', () => {
    const branches = [{ row_key: 'B', data: { BRN_NAME: 'Port' } }]
    expect(toSave('PDP', { BRN_CODE: 'B', BRN_NAME: 'Old', PDP_NAME: ' Export ', EMAIL: ' ' }, branches)).toEqual({
      ...{ BRN_CODE: 'B', BRN_NAME: 'Port', PDP_NAME: 'Export' },
    })
    expect(toSave('PDP', { BRN_CODE: 'gone', BRN_NAME: 'Old' }, branches)).toEqual({
      BRN_CODE: 'gone',
      BRN_NAME: 'Old',
    })
    expect(toSave('PRB', { BRN_CODE: 'B', BRN_NAME: 'New name' }, branches).BRN_NAME).toBe('New name')
  })
})

describe('unread', () => {
  it('gives the reason of the first question without an answer', () => {
    expect(unread({ error: null }, undefined)).toBe('')
    expect(unread({ error: null }, { error: { message: 'Down' } }, { error: { message: 'Later' } })).toBe('Down')
    expect(unread({ error: { message: '' } })).toBe('Something went wrong')
  })
})
