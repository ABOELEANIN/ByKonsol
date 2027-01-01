// @vitest-environment jsdom
// The cards of ALL SETTINGS: closed at first on every visit, and opened by the address.
import { act, createElement } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { SettingsCard, SettingsVisit } from '@/shared/ui/SettingsCard'
import { partOf } from './support/part'

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}))
beforeEach(() => {
  window.history.replaceState(null, '', '/settings')
})

const card = (id = 'system') =>
  partOf(SettingsCard, { id, title: 'SYSTEM', icon: 'settings', children: createElement('input') } as const)
type Card = Awaited<ReturnType<typeof card>>
const heading = (c: Card) => c.at.querySelector<HTMLButtonElement>('button[aria-expanded]')!
const state = (c: Card) => heading(c).getAttribute('aria-expanded')
const press = (c: Card) => act(async () => heading(c).click())

it('starts closed without its content, again on the next visit', async () => {
  const first = await card()
  expect([state(first), first.at.querySelector('input')]).toEqual(['false', null])
  await press(first)
  expect(state(first)).toBe('true')
  await first.leave()
  const second = await card()
  expect(state(second)).toBe('false')
  await second.leave()
})

it('closing keeps what was typed', async () => {
  const c = await card()
  await press(c)
  c.at.querySelector('input')!.value = 'half a password'
  await press(c)
  expect(c.at.querySelector('input')!.closest('[hidden]')).not.toBeNull()
  await press(c)
  expect(c.at.querySelector('input')!.value).toBe('half a password')
  await c.leave()
})

it('the address opens one card, and its other parts stay for the screen in it', async () => {
  window.history.replaceState(null, '', '/settings?open=e-mail&google=mona#fn-1')
  const [mail, other] = [await card('e-mail'), await card('other')]
  expect([state(mail), state(other)]).toEqual(['true', 'false'])
  expect(window.location.search + window.location.hash).toBe('?google=mona#fn-1')
  await mail.leave()
  await other.leave()
})

it('an open card that is drawn anew for another organization stays open, a closed one closed', async () => {
  const props = (key: string) => ({ k: key })
  const Cards = ({ k }: { k: string }) =>
    createElement(
      SettingsVisit,
      null,
      ...['a', 'b'].map(id =>
        createElement(SettingsCard, { key: id + k, id, title: id, icon: 'settings', children: null } as const),
      ),
    )
  const p = await partOf(Cards, props('1'))
  const states = () => [...p.at.querySelectorAll('button')].map(b => b.getAttribute('aria-expanded'))
  await p.press('a')
  await p.show(props('2'))
  expect(states()).toEqual(['true', 'false'])
  await p.press('a')
  await p.show(props('3'))
  expect(states()).toEqual(['false', 'false'])
  await p.press('b')
  await p.leave()
  const again = await partOf(Cards, props('3')) // another visit
  expect([...again.at.querySelectorAll('button')].map(b => b.getAttribute('aria-expanded'))).toEqual(['false', 'false'])
  await again.leave()
})

it('the address of a group opens its card and the group, and no other group', async () => {
  window.history.replaceState(null, '', '/settings?open=finance')
  const group = (id: string) =>
    createElement(SettingsCard, { key: id, id, title: id, icon: 'settings', inside: true, children: null } as const)
  const groups = ['customs', 'finance']
  const props = {
    id: 'modules',
    title: 'modules',
    icon: 'settings',
    holds: groups,
    children: groups.map(group),
  } as const
  const states = (at: Element) => [...at.querySelectorAll('button')].map(b => b.getAttribute('aria-expanded'))
  const p = await partOf(SettingsCard, props)
  expect(states(p.at)).toEqual(['true', 'false', 'true'])
  expect(window.location.search).toBe('')
  await p.leave()
  const next = await partOf(SettingsCard, props) // another visit, without the address
  expect(states(next.at)).toEqual(['false'])
  await next.leave()
})
