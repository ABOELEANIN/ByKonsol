// Picture columns of Master Data (country flags): only files of this site and https links become an <img>.
import { describe, expect, it } from 'vitest'
import { pictureSrc } from '@/features/master-data/lib/picture'

describe('pictureSrc', () => {
  it.each(['/flags/32/eg.png', 'https://example.com/a.png'])('shows %s', v => {
    expect(pictureSrc(v)).toBe(v)
  })
  it.each([
    '',
    null,
    undefined,
    'EG',
    '//evil.example/a.png',
    '/\\\\evil.example/a.png',
    'http://example.com/a.png',
    'javascript:alert(1)',
    'data:image/svg+xml,x',
  ])('does not show %s', v => {
    expect(pictureSrc(v)).toBeNull()
  })
})
