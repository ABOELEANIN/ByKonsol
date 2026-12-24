// @vitest-environment jsdom
// The phone-sized view of a page: only for the Portal Super Admin, on a wide screen.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import MobilePreview from '@/features/access/components/MobilePreview'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const open = async (role: string) => {
  backend.is = fakeDb({ users: { portal_role: role } }, { id: 'u1' }).db
  page = await partOf(MobilePreview, {})
}
const wide = (w: number, h = 1000) =>
  act(async () => {
    Object.assign(window, { innerWidth: w, innerHeight: h })
    window.dispatchEvent(new Event('resize'))
  })
const frame = () => page.at.querySelector('iframe')
beforeEach(async () => {
  sessionStorage.clear()
  window.history.replaceState(null, '', '/orders?q=1')
  await wide(1400)
})
afterEach(() => page.leave())

it('nobody else sees it, and it is not offered on a phone', async () => {
  await open('logistics_manager')
  expect(page.text()).toBe('')
  expect(page.button('Mobile view')).toBeUndefined()
  await page.leave()
  await open('super_admin')
  expect(page.button('Mobile view')).toBeDefined()
  await wide(500)
  expect(page.button('Mobile view')).toBeUndefined()
})

it('shows this page in the size of the chosen phone, upright or turned', async () => {
  await open('super_admin')
  await page.press('Mobile view')
  expect(frame()?.getAttribute('src')).toBe('/orders?q=1')
  expect(page.text()).toContain('393 × 852')
  expect(document.body.style.overflow).toBe('hidden')
  await page.press('iPad mini')
  expect(page.text()).toContain('768 × 1024 · 87%')
  await page.press('⟳ ROTATE')
  expect(page.text()).toContain('1024 × 768')
  await wide(800)
  await page.press('ACTUAL SIZE')
  expect(page.text()).not.toContain('%')
  await page.press('← BACK')
  await page.press('↻ RELOAD')
  expect(frame()).not.toBeNull()
})

it('ESC closes it, and the chosen phone is remembered', async () => {
  await open('super_admin')
  await page.press('Mobile view')
  await page.press('Pixel 7')
  await page.leave()
  await open('super_admin')
  expect(page.text()).toContain('412 × 915')
  await act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
  expect(frame()).toBeNull()
  expect(document.body.style.overflow).toBe('')
  await page.press('Mobile view')
  await page.press('✕ EXIT MOBILE VIEW')
  expect(frame()).toBeNull()
})
