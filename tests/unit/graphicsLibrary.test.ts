// @vitest-environment jsdom
// APP GRAPHICS SETTINGS: every picture of the app that is not an icon, in closed groups.
import { existsSync, readdirSync } from 'node:fs'
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
// a place of My MAP that waits for its picture
vi.mock('@/shared/lib/mapPictures', async original => {
  const real = await original<typeof import('@/shared/lib/mapPictures')>()
  return { ...real, NEEDED_PICTURES: { ...real.NEEDED_PICTURES, 'truck-new': { label: 'Truck', standIn: 'truck' } } }
})
import GraphicsLibrary from '@/features/platform/components/graphics/GraphicsLibrary'
import { graphicGroups, type Graphic } from '@/features/platform/lib/graphics'
import type { Group } from '@/features/platform/lib/groups'
import { ownIconsCss } from '@/shared/lib/ownIcons'

const flat = (groups: Group<Graphic>[]): Graphic[] => groups.flatMap(g => [...(g.items ?? []), ...flat(g.inner ?? [])])
const all = flat(graphicGroups(() => false)).filter(g => !g.needed)
const files = (dir: string, end: string) => readdirSync(`public${dir}`).filter(f => f.endsWith(end))

it('lists every picture of the map, 3D model, logo and flag, and each file is there', () => {
  const listed = new Set(all.map(g => g.file))
  const there = [
    ...files('/icons/v1/map', '.webp').map(f => `/icons/v1/map/${f}`),
    ...files('/models/v1', '.glb').map(f => `/models/v1/${f}`),
    ...files('/pwa', '.png')
      .filter(f => !f.includes('_1x'))
      .map(f => `/pwa/${f}`),
    ...files('/flags/256', '.png').map(f => `/flags/256/${f}`),
  ]
  expect([...listed].sort()).toEqual(there.sort())
  expect(listed.size).toBe(all.length)
  const shown = all.map(g => /url\(([^()]+)\)/.exec(g.picture)?.[1])
  expect(shown.filter(f => !f || !existsSync(`public${f}`))).toEqual([])
})

it('an uploaded picture of the map takes the place of the built-in one', () => {
  const at = '2027-01-01T10:00:00Z'
  const css = ownIconsCss([{ name: 'graphic-ship-bulk', updated_at: at }])
  expect(css).toBe(`:root{--graphic-ship-bulk:url(/icons/own/graphic-ship-bulk/dark/${Date.parse(at)})}`)
  expect(all.find(g => g.name === 'ship-bulk')?.picture).toMatch(/^var\(--graphic-ship-bulk,url\(/)
})

let page: { leave: () => Promise<unknown> }
beforeEach(() => vi.stubGlobal('fetch', async () => new Response()))
afterEach(async () => {
  await page?.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('opens with closed groups, finds a graphic, and keeps an uploaded picture under its own name', async () => {
  class Picture {
    naturalWidth = 200
    naturalHeight = 200
    onload = () => {}
    set src(_: string) {
      setTimeout(() => this.onload())
    }
  }
  vi.stubGlobal('Image', Picture)
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/webp;base64,AA')
  const server = fakeDb({ app_icons: [], 'app_icons.upsert': null, 'app_icons.delete': [{ name: 'x' }] })
  client.db = server.db
  const p = await partOf(GraphicsLibrary, {})
  page = p
  const cards = () => [...p.at.querySelectorAll('li')].map(c => c.dataset.testid)
  const open = (title: string) =>
    act(async () => [...p.at.querySelectorAll('button')].find(b => b.textContent?.includes(title))?.click())
  expect(p.at.querySelectorAll('[aria-expanded=false]').length).toBe(5)
  expect(cards()).toEqual([])
  await open('MY MAP')
  expect(cards()).toEqual([])
  await open('Ships, planes and trucks')
  expect(cards()).toContain('graphic-ship-bulk')
  await p.type('egypt', 'input[type=search]')
  expect(cards()).toEqual(['graphic-EG'])
  expect(p.button('REPLACE')).toBeFalsy()
  await p.type('bulk carrier', 'input[type=search]')
  expect(cards()).toEqual(['graphic-ship-bulk'])
  await p.press('REPLACE')
  const boxes = p.at.querySelectorAll<HTMLInputElement>('input[type=file]')
  expect(boxes.length).toBe(1)
  Object.defineProperty(boxes[0], 'files', { value: [new File(['x'], 'ship.png')] })
  await act(async () => void boxes[0].dispatchEvent(new Event('change', { bubbles: true })))
  await act(async () => void (await new Promise(r => setTimeout(r, 5))))
  server.answers.app_icons = [{ name: 'graphic-ship-bulk', note: 'New ship', updated_at: '2027-01-01T10:00:00Z' }]
  await p.press('SAVE FOR EVERYONE')
  expect(server.last('app_icons', 'upsert')).toMatchObject({ name: 'graphic-ship-bulk' })
  expect(p.at.querySelector('[role=dialog]')).toBeNull()
  expect(p.text()).toContain('New ship')
  server.answers.app_icons = []
  await p.press('REMOVE MY PICTURE')
  expect(p.text()).not.toContain('YOUR PICTURE')
  // what has no picture yet is asked for first
  await p.type('truck-new', 'input[type=search]')
  expect(p.text()).toContain('GRAPHICS NEEDED')
  expect(p.button('UPLOAD')).toBeTruthy()
  expect(p.text()).not.toContain('DOWNLOAD')
  // the trucks stand under their class, named by code and description, and are downloaded under that name
  await p.type('TMCL', 'input[type=search]')
  expect(p.text()).toContain('Tomnya')
  expect(p.text()).toContain('TMCL-TOMNYA, CLOSED')
  expect([...p.at.querySelectorAll('a')].map(a => a.download)).toEqual([
    'TMCL-TOMNYA, CLOSED.webp',
    'TMCL-TOMNYA, CLOSED.glb',
  ])
  await p.type('nothing like this', 'input[type=search]')
  expect(p.text()).toContain('Nothing found.')
})
