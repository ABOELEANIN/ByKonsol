// @vitest-environment jsdom
// The cards of ALL SETTINGS: closed at first, kept open once opened, and opened by the address.
import { act, createElement } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { partOf } from './support/part'

let path = '/settings'
vi.mock('next/navigation', () => ({
  usePathname: () => path,
  useSearchParams: () => new URLSearchParams(window.location.search),
}))
beforeEach(() => {
  localStorage.clear()
  path = '/settings'
  window.history.replaceState(null, '', '/settings')
})

const card = (id = 'system') =>
  partOf(SettingsCard, { id, title: 'SYSTEM', icon: 'settings', children: createElement('input') } as const)
type Card = Awaited<ReturnType<typeof card>>
const heading = (c: Card) => c.at.querySelector<HTMLButtonElement>('button[aria-expanded]')!
const state = (c: Card) => heading(c).getAttribute('aria-expanded')
const press = (c: Card) => act(async () => heading(c).click())

it('starts closed without its content, and stays open in this browser once opened', async () => {
  const first = await card()
  expect([state(first), first.at.querySelector('input')]).toEqual(['false', null])
  await press(first)
  expect(state(first)).toBe('true')
  await first.leave()
  const second = await card()
  expect(state(second)).toBe('true')
  await press(second)
  await second.leave()
  const third = await card()
  expect(state(third)).toBe('false')
  await third.leave()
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

it('on the page of one setting the card is open, and a broken memory does no harm', async () => {
  localStorage.setItem('byk_settings_open', '{')
  const listed = await card()
  expect(state(listed)).toBe('false')
  await listed.leave()
  path = '/settings/system'
  const alone = await card()
  expect(state(alone)).toBe('true')
  await alone.leave()
})
