// ASVS V1: text placed into HTML is escaped.
import { describe, expect, it } from 'vitest'
import { errorText, escapeHtml, formatSize } from '@/shared/lib/format'

describe('escapeHtml', () => {
  it('escapes markup', () =>
    expect(escapeHtml('<img src=x onerror="a&b">')).toBe('&lt;img src=x onerror="a&amp;b"&gt;'))
})
describe('formatSize', () => {
  it('shows KB and MB', () => {
    expect(formatSize(10)).toBe('1 KB')
    expect(formatSize(5 * 1048576)).toBe('5.0 MB')
  })
})
describe('errorText', () => {
  it('reads Error, PostgREST error objects and strings', () => {
    expect(errorText(new Error('boom'))).toBe('boom')
    expect(errorText({ message: 'permission denied', code: '42501' })).toBe('permission denied')
    expect(errorText(undefined)).toBe('')
  })
})
