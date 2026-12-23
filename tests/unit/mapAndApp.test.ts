// @vitest-environment jsdom
// Small parts of every screen: the way travelled on My MAP, its full screen, INSTALL APP, and what a mail server answers.
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { friendlyError } from '@/features/messaging/lib/imap'
import { useMapWindow } from '@/features/my-map/components/state/useMapWindow'
import { splitRoute } from '@/features/my-map/lib/map-helpers'
import AppRefresh from '@/shared/ui/AppRefresh'
import { screenOf } from './support/hook'

afterEach(() => vi.unstubAllGlobals())

it('splits a route at the place of the ship, in the direction it sails', () => {
  const route: [number, number, number][] = [
    [0, 0, 0],
    [0, 10, 100],
    [0, 30, 300],
  ]
  expect(splitRoute(route, 0.5, 'A', 'UNDERWAY')).toEqual({
    done: [
      [0, 0],
      [0, 10],
      [0, 15],
    ],
    todo: [
      [0, 15],
      [0, 30],
    ],
  })
  const back = splitRoute(route, 0.5, 'B', 'UNDERWAY')
  expect(back.done).toEqual([
    [0, 30],
    [0, 15],
  ])
  expect(back.todo).toEqual([
    [0, 15],
    [0, 10],
    [0, 0],
  ])
  expect(splitRoute(route, 0.5, 'B', 'ARRIVED')).toEqual({
    done: [],
    todo: [
      [0, 30],
      [0, 10],
      [0, 0],
    ],
  })
})

it('full screen fills the window where the browser has none; ESC leaves the close-up first', async () => {
  const closeUp = { open: true, leave: vi.fn() }
  const { now, does, leave } = await screenOf(() => useMapWindow(false, closeUp))
  const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await does(h => h.toggleFull())
  expect(now.is.full).toBe('css')
  await does(escape)
  expect(closeUp.leave).toHaveBeenCalledTimes(1)
  expect(now.is.full).toBe('css')
  closeUp.open = false
  await does(escape)
  expect(now.is.full).toBe('')
  await leave()
  escape()
  expect(closeUp.leave).toHaveBeenCalledTimes(1)
})

it('INSTALL APP is offered while the browser offers it, and asks once', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const at = document.createElement('div')
  const root = createRoot(at)
  await act(async () => root.render(createElement(AppRefresh)))
  const install = () => at.querySelector<HTMLButtonElement>('[aria-label="Install app"]')
  const offer = (prompt: () => Promise<unknown>) =>
    act(async () => {
      window.__bykInstall = Object.assign(new Event('beforeinstallprompt'), { prompt })
      window.dispatchEvent(new Event('byk-install'))
    })
  expect(install()).toBeNull()
  const prompt = vi.fn(async () => Promise.reject(new Error('used already')))
  await offer(prompt)
  await act(async () => install()!.click())
  expect(prompt).toHaveBeenCalledTimes(1)
  expect(install()).toBeNull()
  await offer(prompt)
  expect(install()).not.toBeNull()
  await act(async () => void window.dispatchEvent(new Event('appinstalled')))
  expect(install()).toBeNull()
  await act(async () => root.unmount())
})

it.each([
  ['535 5.7.139 SmtpClientAuthentication is disabled', 'Microsoft 365 blocks sending'],
  ['AUTHENTICATE XOAUTH2 failed', 'Reconnect the mailbox'],
  ['self-signed certificate', 'secure connection failed'],
  ['Greeting never came', 'Greeting never came'],
])('a mail server that answers "%s" is explained', (raw, text) => {
  expect(friendlyError({ response: raw }, 'SMTP')).toMatch(new RegExp(`^SMTP: .*${text}`))
})
