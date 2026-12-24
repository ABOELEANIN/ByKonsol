import { describe, expect, it } from 'vitest'
import {
  EDITOR,
  builtInDraft,
  catalogOf,
  changed,
  hasNamelessGroup,
  moved,
  pathTo,
  savedDraft,
  stepped,
  toStore,
  withGroup,
  withInside,
  withoutGroup,
  type MenuNode,
} from '@/features/navigation/lib/menuDraft'
import type { LayoutRow, NavLink } from '@/features/navigation/components/NavLayout'

const page = (href: string): NavLink => ({ href, label: href.slice(1).toUpperCase(), icon: '', roles: [] })
const cat = catalogOf({
  top: [page('/map')],
  groups: [
    { key: 'ops', label: 'OPERATIONS', color: '#111111', items: [page('/orders'), page('/map')] },
    { key: 'set', label: 'SETTINGS', color: '#222222', items: [page(EDITOR)] },
  ],
})
const link = (cid: string, parent: string | null = null): MenuNode => ({ cid, parent, kind: 'link', href: '/' + cid })
const group = (cid: string, parent: string | null = null): MenuNode => ({ cid, parent, kind: 'group', label: cid })
// g( a, h( b ) ), c
const menu = [group('g'), link('a', 'g'), group('h', 'g'), link('b', 'h'), link('c')]
const order = (d: MenuNode[]) => d.map(n => `${n.parent ?? ''}/${n.cid}`).join(' ')

describe('the menu layout editor', () => {
  it('starts with every page once, in its built-in group', () => {
    const d = builtInDraft(cat)
    expect(d.filter(n => n.kind === 'link').map(n => n.href)).toEqual(['/map', '/orders', EDITOR])
    expect(d.map(n => pathTo(d, n.cid)[0] || n.href)).toEqual([
      '/map',
      'OPERATIONS',
      'OPERATIONS',
      'SETTINGS',
      'SETTINGS',
    ])
  })

  it('adds pages that a stored layout does not know to their group, and makes that group again when it is gone', () => {
    const rows = [
      { id: '2', parent_id: '1', kind: 'link', href: '/map', sort_order: 1, hidden: true },
      { id: '1', parent_id: null, kind: 'group', group_key: 'ops', label: 'MY WORK', color: null, sort_order: 0 },
    ] as unknown as LayoutRow[]
    const d = savedDraft(rows, cat)
    expect(d.slice(0, 2).map(n => n.cid)).toEqual(['1', '2'])
    expect(d.find(n => n.href === '/orders')?.parent).toBe('1')
    const settings = d.find(n => n.group_key === 'set')
    expect(settings?.label).toBe('SETTINGS')
    expect(d.find(n => n.href === EDITOR)?.parent).toBe(settings?.cid)
  })

  it('puts a group with a parent inside it, in the built-in menu and next to a stored layout', () => {
    const inside = { key: 'mail', label: 'MESSAGES', color: '#333333', items: [page('/mail')], parent: 'set' }
    const nested = catalogOf({ top: [], groups: [...cat.groups, inside] })
    const rows = [{ id: '1', parent_id: null, kind: 'link', href: '/map', sort_order: 0 }] as unknown as LayoutRow[]
    for (const d of [builtInDraft(nested), savedDraft(rows, nested)]) {
      const mail = d.find(n => n.href === '/mail')
      expect(pathTo(d, mail?.cid ?? '').slice(0, 2)).toEqual(['SETTINGS', 'MESSAGES'])
    }
  })

  it('moves a node, but never a group into itself', () => {
    expect([...withInside(menu, 'g')]).toEqual(['g', 'a', 'h', 'b'])
    expect(order(moved(menu, 'c', 'g'))).toBe('/g g/a g/h g/c h/b')
    expect(order(moved(menu, 'c', 'g', 'a'))).toBe('/g g/c g/a g/h h/b')
    expect(order(moved(menu, 'b', null))).toBe('/g g/a g/h /c /b')
    expect(moved(menu, 'g', 'h')).toBe(menu)
    expect(moved(menu, 'none', null)).toBe(menu)
    expect(order(moved([group('g'), link('a')], 'a', 'g'))).toBe('/g g/a')
  })

  it('steps among siblings only', () => {
    expect(order(stepped(menu, 'h', -1))).toBe('/g g/h g/a h/b /c')
    expect(order(stepped(menu, 'c', -1))).toBe('/c g/a g/h h/b /g')
    expect(stepped(menu, 'a', -1)).toBe(menu)
    expect(stepped(menu, 'c', 1)).toBe(menu)
    expect(stepped(menu, 'none', 1)).toBe(menu)
  })

  it('makes and removes groups; the contents of a removed group move up', () => {
    const more = withGroup(menu, 'g')
    expect(more.at(-1)).toMatchObject({ parent: 'g', kind: 'group', label: 'NEW GROUP', color: '#A855F7' })
    expect(order(withoutGroup(menu, 'h'))).toBe('/g g/a g/b /c')
    expect(order(withoutGroup(menu, 'g'))).toBe('/a /h h/b /c')
    expect(pathTo(menu, 'h')).toEqual(['g', 'h'])
    expect(hasNamelessGroup(menu)).toBe(false)
    expect(hasNamelessGroup(changed(menu, 'h', { label: ' ' }))).toBe(true)
  })

  it('stores parents before their contents, and never hides the editor itself', () => {
    const d = [...changed(menu, 'a', { hidden: true }), { ...link('e'), href: EDITOR, hidden: true }]
    const stored = toStore(d)
    expect(stored.map(n => `${n.parent ?? ''}/${n.cid}:${n.sort_order}`)).toEqual([
      '/g:0',
      'g/a:0',
      'g/h:1',
      'h/b:0',
      '/c:1',
      '/e:2',
    ])
    expect(stored.filter(n => n.hidden).map(n => n.cid)).toEqual(['a'])
  })
})
