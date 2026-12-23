import { describe, expect, it } from 'vitest'
import { groupDocs } from '@/features/documents/lib/groupDocs'

const docs = [
  { code: 'a', group_no: 1, group_title: 'Guides', title: 'Reading guide' },
  { code: 'b', group_no: 2, group_title: 'Decks', title: 'Short deck' },
  { code: 'c', group_no: 1, group_title: 'Guides', title: 'Second' },
]
const french = (text: string) => (text === 'Short deck' ? 'Courte présentation' : text)
const codes = (search: string, t = (text: string) => text) =>
  groupDocs(docs, search, t).map(g => [g.no, g.title, g.docs.map(d => d.code).join('')])

describe('the documents by group', () => {
  it('keeps the order of the list and puts a group together once', () => {
    expect(codes('')).toEqual([
      [1, 'Guides', 'ac'],
      [2, 'Decks', 'b'],
    ])
  })
  it('finds a title in capitals or with spaces around it, and leaves empty groups out', () => {
    expect(codes('  SECOND ')).toEqual([[1, 'Guides', 'c']])
  })
  it('finds a whole group by its title', () => {
    expect(codes('guides')).toEqual([[1, 'Guides', 'ac']])
  })
  it('finds a title in English and in the language of the reader', () => {
    expect(codes('courte', french)).toEqual([[2, 'Decks', 'b']])
    expect(codes('short', french)).toEqual([[2, 'Decks', 'b']])
  })
  it('gives nothing when nothing fits', () => {
    expect(codes('zzz')).toEqual([])
  })
})
