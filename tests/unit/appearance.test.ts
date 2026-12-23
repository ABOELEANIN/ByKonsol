// @vitest-environment jsdom
// The theme of a person on every page: colours written in the screens follow it, the LIGHT / DARK button and the device change it.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apGet } from '@/features/appearance/data/store'
import { useAppearance } from '@/features/appearance/lib/useAppearance'
import { DEFAULT_DARK, DEFAULT_LIGHT, OCEAN, PRESETS } from '@/features/appearance/lib/themes'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

const html = document.documentElement
const own = PRESETS.find(t => t.a1 !== OCEAN[0] && t.mode === 'dark')!
const device = new EventTarget() as EventTarget & { matches: boolean }
const reload = vi.fn()
let server: ReturnType<typeof fakeDb>

/** What the browser remembers when the page opens */
const opens = async (saved: object, base = 'dark') => {
  localStorage.setItem('byk-appearance', JSON.stringify(saved))
  html.setAttribute('data-theme', base)
  return screenOf(useAppearance)
}
const settled = () => act(async () => void (await new Promise(done => setTimeout(done, 0))))

beforeEach(() => {
  server = fakeDb({}, { id: 'me' })
  backend.is = server.db
  device.matches = false
  vi.stubGlobal('matchMedia', () => device)
  vi.stubGlobal('location', { reload })
})
afterEach(() => {
  vi.unstubAllGlobals()
  reload.mockReset()
  localStorage.clear()
  sessionStorage.clear()
  document.body.innerHTML = ''
})

it('the standard colours in a screen become those of the theme, also in what appears later', async () => {
  document.body.innerHTML = `
    <svg><path fill="${OCEAN[0]}"></path></svg>
    <p stroke="${OCEAN[1].toUpperCase()}"></p>
    <div data-byk-ap><i fill="${OCEAN[0]}"></i></div>`
  const { leave } = await opens({ theme: own.id })
  expect(document.querySelector('path')?.getAttribute('fill')).toBe(own.a1)
  expect(document.querySelector('p')?.getAttribute('stroke')).toBe(own.a2)
  expect(document.querySelector('i')?.getAttribute('fill')).toBe(OCEAN[0]) // a sample of a theme keeps its colours

  document.body.insertAdjacentHTML('beforeend', `text<b><u fill="${OCEAN[0]}"></u></b>`)
  await settled()
  expect(document.querySelector('u')?.getAttribute('fill')).toBe(own.a1)
  document.querySelector('u')?.setAttribute('fill', OCEAN[2])
  await settled()
  expect(document.querySelector('u')?.getAttribute('fill')).toBe(own.a3)

  await leave()
  document.querySelector('u')?.setAttribute('fill', OCEAN[2])
  await settled()
  expect(document.querySelector('u')?.getAttribute('fill')).toBe(OCEAN[2])
})

it('the LIGHT / DARK button chooses the standard theme of that side and opens the page again', async () => {
  const { leave } = await opens({ theme: DEFAULT_DARK })
  html.setAttribute('data-theme', 'light')
  await settled()
  expect(apGet().theme).toBe(DEFAULT_LIGHT)
  expect(reload).toHaveBeenCalledTimes(1)
  html.setAttribute('data-byk-preview', '') // a theme that is only tried is no choice
  html.setAttribute('data-theme', 'dark')
  await settled()
  expect(apGet().theme).toBe(DEFAULT_LIGHT)
  html.removeAttribute('data-byk-preview')
  await leave()
})

it('follows the device only when the person asked for it', async () => {
  let { leave } = await opens({ theme: own.id })
  device.dispatchEvent(new Event('change'))
  expect(reload).not.toHaveBeenCalled()
  await leave()
  leave = (await opens({ theme: 'system' })).leave
  device.dispatchEvent(new Event('change'))
  expect(reload).toHaveBeenCalledTimes(1)
  await leave()
  device.dispatchEvent(new Event('change'))
  expect(reload).toHaveBeenCalledTimes(1)
})

it('a page that opened on the wrong side opens again once, not for ever', async () => {
  let { leave } = await opens({ theme: DEFAULT_DARK }, 'light')
  expect(html.getAttribute('data-theme')).toBe('dark')
  expect(reload).toHaveBeenCalledTimes(1)
  await leave()
  leave = (await opens({ theme: DEFAULT_DARK }, 'light')).leave
  expect(reload).toHaveBeenCalledTimes(1)
  expect(document.getElementById('byk-theme-css')).not.toBeNull()
  await leave()
})

it('a newer choice made on another device comes to this one', async () => {
  server.answers.ui_table_layouts = { pref: { theme: own.id, ts: 20 } }
  const { leave } = await opens({ theme: DEFAULT_DARK, ts: 10 })
  await settled()
  expect(apGet().theme).toBe(own.id)
  expect(reload).toHaveBeenCalledTimes(1)
  await leave()
})
