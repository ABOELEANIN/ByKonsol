// @vitest-environment jsdom
// The editor of the sign-in page: nothing is published over a page that could not be read, and a draft is never lost by itself.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import LoginEditor from '@/features/platform/components/website/LoginEditor'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
const live = { content: { brand: 'Nile Portal' }, updated_at: '2026-12-01T10:00:00Z' }
beforeEach(() => {
  server = fakeDb({ site_content: live, 'rpc.fn_publish_site': '2026-12-24T10:00:00Z' })
  backend.is = server.db
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})
const opened = () => partOf(LoginEditor, {})
type Part = Awaited<ReturnType<typeof opened>>
const brand = (part: Part) => part.at.querySelector<HTMLInputElement>('input[maxlength="40"]')!.value
const picks = (part: Part, nth: number, type: string, size: number) =>
  act(async () => {
    const input = part.at.querySelectorAll<HTMLInputElement>('input[type=file]')[nth]
    const file = new File(['x'], 'picture', { type })
    Object.defineProperty(file, 'size', { value: size })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await new Promise(done => setTimeout(done, 20))
  })

it('publishes what was typed; after a refusal the draft stays', async () => {
  const part = await opened()
  expect(brand(part)).toBe('Nile Portal')
  expect(part.button('Publish')?.disabled).toBe(true)
  await part.type('Nile Sign-in', 'input[maxlength="40"]')
  await part.type('Closed on Friday', 'textarea')
  server.answers['rpc.fn_publish_site'] = { error: { message: 'Not allowed' } }
  await part.press('Publish')
  expect(part.text()).toContain('Not published: Not allowed')
  await part.leave()

  server.answers['rpc.fn_publish_site'] = '2026-12-24T10:00:00Z'
  const later = await opened()
  expect(later.text()).toContain('Your unpublished changes from last time are back')
  expect(brand(later)).toBe('Nile Sign-in')
  await later.press('Publish')
  expect(server.last('rpc.fn_publish_site', 'call')).toMatchObject({
    p_key: 'login',
    p_content: { brand: 'Nile Sign-in', note: 'Closed on Friday' },
  })
  expect(later.button('Publish')?.disabled).toBe(true)
  await later.leave()
})

it('a page that cannot be read is not changed', async () => {
  server.answers.site_content = { error: { message: 'Failed to fetch' } }
  const part = await opened()
  await part.type('Mine', 'input[maxlength="40"]')
  expect(part.text()).toContain('Could not load the sign-in page: Failed to fetch')
  expect(part.button('Publish')?.disabled).toBe(true)
  await part.leave()
})

it('changes are thrown away, or the original design put back, only after a yes', async () => {
  const ask = vi.fn(() => false)
  vi.stubGlobal('confirm', ask)
  const part = await opened()
  await part.type('Mine', 'input[maxlength="40"]')
  await part.press('Discard')
  await part.press('Restore the original design')
  expect(brand(part)).toBe('Mine')
  ask.mockReturnValue(true)
  await part.press('Discard')
  expect(brand(part)).toBe('Nile Portal')
  await part.press('Restore the original design')
  expect(brand(part)).not.toBe('Nile Portal')
  await part.leave()
})

it.each([
  [0, 'text/html', 10, 'Use a PNG, SVG, JPG or WebP picture for the logo.'],
  [0, 'image/png', 200_000, 'The logo must be 150 KB or smaller.'],
  [1, 'image/gif', 10, 'Use a JPG, PNG or WebP picture for the background.'],
  [1, 'image/png', 16_000_000, 'The background picture must be 15 MB or smaller.'],
  [1, 'image/png', 10, 'Could not read this picture.'],
])('picture %i of the kind %s with %i bytes: %s', async (nth, type, size, text) => {
  vi.stubGlobal('createImageBitmap', async () => Promise.reject(new Error('broken')))
  vi.stubGlobal(
    'Image',
    class {
      onerror = () => {}
      set src(_: string) {
        setTimeout(() => this.onerror(), 0)
      }
    },
  )
  const part = await opened()
  await picks(part, nth, type, size)
  expect(part.text()).toContain(text)
  await part.leave()
})

it('a logo is shown, and the MyLogistics logo comes back', async () => {
  const part = await opened()
  await picks(part, 0, 'image/png', 10)
  expect(part.at.querySelector<HTMLImageElement>('.le-logo img')?.src).toMatch(/^data:image\/png/)
  await part.press('Use the MyLogistics logo')
  expect(part.at.querySelector('.le-logo img')).toBeNull()
  await part.leave()
})
