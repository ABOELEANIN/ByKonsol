import { describe, expect, it } from 'vitest'
import { csvBlob, csvCell, csvOf } from '@/shared/lib/csv'

describe('CSV files', () => {
  it.each([
    [null, ''],
    [undefined, ''],
    [0, '0'],
    [-12.5, '-12.5'],
    ['plain', 'plain'],
    ['a,b', '"a,b"'],
    ['say "yes"', '"say ""yes"""'],
    ['two\nlines', '"two\nlines"'],
    ['=1+1', "'=1+1"],
    ['+20', "'+20"],
    ['-x', "'-x"],
    ['@name', "'@name"],
    ['=A1,"b"', '"\'=A1,""b"""'],
    [{ a: 1 }, '"{""a"":1}"'],
  ])('%j is written as %s', (value, text) => {
    expect(csvCell(value)).toBe(text)
  })

  it('names every field once, also one that only a later row has', () => {
    expect(csvOf([{ a: 1 }, { a: 2, b: 'x' }])).toBe('a,b\r\n1,\r\n2,x')
  })

  it('starts with the mark that makes Excel read Arabic', async () => {
    const bytes = new Uint8Array(await csvBlob('a').arrayBuffer())
    expect([...bytes]).toEqual([0xef, 0xbb, 0xbf, 0x61])
  })
})
