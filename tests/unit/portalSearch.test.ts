// The portal search: which finds come first, what stays while the server is asked, groups, completion, last searches.
import { describe, expect, it } from 'vitest'
import { SCOPES, typeColor, typeHeading, type Hit } from '@/shared/ui/search/places'
import { completionOf, findHits, groupHits, score, withRecent } from '@/shared/ui/search/rules'

const hit = (title: string, more: Partial<Hit> = {}): Hit => ({ type: 'Person', id: title, title, href: '/', ...more })
const none = { words: '', hits: [] }

describe('how well a find fits', () => {
  it.each([
    ['nile foods', 100],
    ['nile', 80],
    ['food', 60],
    ['oods', 40],
    ['manu', 25],
    ['3000', 20],
    ['xyz', 0],
  ])('%s: %i', (words, points) => {
    expect(score(hit('Nile Foods', { keys: 'customer manufacturer', sub: 'Customer · 300001' }), words)).toBe(points)
  })
  it('a word starts after a space, & , / or -', () => {
    for (const t of ['Users & Logins', 'Users/Logins', 'Users-Logins']) expect(score(hit(t), 'log')).toBe(60)
  })
})

describe('the finds', () => {
  it('without words: twelve actions and pages', () => {
    const hits = findHits('', none, 'all')
    expect(hits).toHaveLength(12)
    expect(hits[0].type).toBe('Action')
    expect(findHits('', none, 'people')).toEqual([])
  })
  it('the best first, and the server before a page that fits as well', () => {
    const hits = findHits('ship', { words: 'ship', hits: [hit('Ship Alpha'), hit('Other')] }, 'all').map(h => h.title)
    expect(hits.slice(0, 3)).toEqual(['Ship Alpha', 'Shipments', 'New shipping request'])
    expect(hits).toContain('Other') // found by a field that is not shown
  })
  it('while the server is asked for other words, only finds that fit them stay', () => {
    const before = { words: 'nil', hits: [hit('Nile Foods'), hit('Nilla')] }
    expect(findHits('nile', before, 'people').map(h => h.title)).toEqual(['Nile Foods'])
  })
  it('only the chosen kinds', () => {
    const answer = { words: 'nile', hits: [hit('Nile Foods', { type: 'Organization' }), hit('Nile Ahmed')] }
    expect(findHits('nile', answer, 'companies').map(h => h.title)).toEqual(['Nile Foods'])
  })
  it('thirty at most', () => {
    const hits = Array.from({ length: 40 }, (_, i) => hit(`Nile ${i}`))
    expect(findHits('nile', { words: 'nile', hits }, 'people')).toHaveLength(30)
  })
})

describe('the list', () => {
  it('groups by kind and numbers on through the groups', () => {
    const groups = groupHits([hit('a'), hit('b', { type: 'Page' }), hit('c')])
    expect(groups.map(g => [g.type, g.first, g.items.map(h => h.title)])).toEqual([
      ['Person', 0, ['a', 'c']],
      ['Page', 2, ['b']],
    ])
  })
  it('every kind that can be chosen has a colour, and a heading in the plural', () => {
    for (const type of SCOPES.flatMap(s => s.types)) expect([type, typeColor(type)]).toEqual([type, expect.any(String)])
    expect(['Organization', 'External organization', 'Goods/service'].map(typeHeading)).toEqual([
      'ORGANIZATIONS',
      'EXTERNAL ORGANIZATIONS',
      'GOODS & SERVICES',
    ])
    expect(typeHeading('New kind')).toBe('NEW KIND')
  })
})

describe('typing', () => {
  it('completes the first title that starts with the words', () => {
    const hits = [hit('Old Nile'), hit('Nile Foods')]
    expect(completionOf('Ni', hits)).toBe('le Foods')
    expect(completionOf('  ni', hits)).toBe('le Foods')
    expect(completionOf('nile ', hits)).toBe('Foods')
    expect(completionOf('foods', hits)).toBe('')
    expect(completionOf(' ', hits)).toBe('')
  })
  it('keeps the last eight searches, each once, the newest first', () => {
    expect(withRecent(['Nile', 'Delta'], 'delta')).toEqual(['delta', 'Nile'])
    expect(withRecent(['1', '2', '3', '4', '5', '6', '7', '8'], '9')).toEqual(['9', '1', '2', '3', '4', '5', '6', '7'])
  })
})
