// public/map-sw.js: a long download stops before the browser ends the service worker, and goes on from the last picture.
import { readFileSync } from 'node:fs'
import { beforeEach, expect, it, vi } from 'vitest'

type Message = {
  data: unknown
  source?: { postMessage: (m: unknown) => void }
  waitUntil: (p: Promise<unknown>) => void
}
let heard: (e: Message) => void
let kept: Map<string, Response>
let usage: number
const get = vi.fn()
const opened = vi.fn()

/** The service worker as the browser starts it: without anything it knew before */
function start() {
  const cache = {
    match: async (u: string) => kept.get(u)?.clone(),
    put: async (u: string, r: Response) => void kept.set(u, r),
    keys: async () => [],
  }
  const caches = { open: async (name: string) => (opened(name), cache), match: cache.match, keys: async () => [] }
  const self = {
    location: { origin: 'https://app.example' },
    addEventListener: (type: string, f: typeof heard) => type === 'message' && (heard = f),
  }
  const navigator = { storage: { estimate: async () => ({ usage, quota: 1e12 }) } }
  new Function('self', 'caches', 'navigator', 'fetch', readFileSync('public/map-sw.js', 'utf8'))(
    self,
    caches,
    navigator,
    get,
  )
}
function ask(data: unknown) {
  const work: Promise<unknown>[] = []
  const said = vi.fn()
  heard({ data, source: { postMessage: said }, waitUntil: p => work.push(p) })
  return { work: Promise.all(work), said: () => said.mock.calls[0]?.[0] }
}
const urls = Array.from({ length: 1000 }, (_, i) => `https://pictures.example/${i}`)
const left = () => ask({ t: 'left', keys: ['world7'] }).said()

beforeEach(() => {
  vi.useFakeTimers()
  kept = new Map()
  usage = 0
  get.mockReset()
  opened.mockReset()
  start()
})

it('stops after four minutes, says what is left, and goes on where it was', async () => {
  // each picture takes two seconds, four at a time: 1,000 need more than eight minutes
  get.mockImplementation(() => new Promise(done => setTimeout(() => done(new Response('x')), 2000)))
  const first = ask({ t: 'warm', key: 'world7', urls })
  await vi.advanceTimersByTimeAsync(60_000)
  expect(left()).toMatchObject({ t: 'left', done: [], again: [], rests: [] })
  expect(left().at.world7).toBeGreaterThan(100)
  await vi.advanceTimersByTimeAsync(190_000)
  await first.work
  const before = get.mock.calls.length
  expect(before).toBeGreaterThan(400)
  expect(before).toBeLessThan(520)
  expect(left()).toMatchObject({ t: 'left', done: [], again: ['world7'] })

  start()
  const waits = ask({ t: 'warm', key: 'world7', urls }) // started again by the browser: it still knows how far it was
  await vi.advanceTimersByTimeAsync(0)
  expect(left().at.world7).toBeGreaterThan(400)
  await vi.advanceTimersByTimeAsync(250_000)
  await waits.work
  const last = ask({ t: 'warm', key: 'world7', urls })
  await vi.advanceTimersByTimeAsync(250_000)
  await last.work
  expect(get).toHaveBeenCalledTimes(1000) // no picture is fetched twice
  expect(left()).toMatchObject({ t: 'left', done: ['world7'], again: [] })
})

it('waits ten minutes after a lost connection, and when there is no room left', async () => {
  get.mockRejectedValue(new Error('offline'))
  await ask({ t: 'warm', key: 'world7', urls }).work
  expect(get.mock.calls.length).toBeLessThan(50)
  expect(left()).toMatchObject({ again: [], rests: ['world7'] })
  await vi.advanceTimersByTimeAsync(600_000)
  expect(left().again).toEqual(['world7'])

  get.mockClear()
  usage = 9 * 1024 ** 3
  await ask({ t: 'warm', key: 'world7', urls }).work
  expect(get).not.toHaveBeenCalled()
  expect(left().again).toEqual([])
})

it('a complete set is known at once after a new start, also while a big one before it is not complete', async () => {
  get.mockImplementation(async () => new Response('x'))
  await ask({ t: 'warm', key: 'night7', urls: urls.slice(0, 5) }).work
  start()
  get.mockImplementation(() => new Promise(() => {}))
  ask({ t: 'warm', key: 'world7', urls })
  ask({ t: 'warm', key: 'night7', urls: urls.slice(0, 5) })
  await vi.advanceTimersByTimeAsync(10)
  expect(ask({ t: 'left', keys: ['world7', 'night7'] }).said().done).toEqual(['night7'])
})

it('the pictures of a country come as rows, and are kept apart', async () => {
  get.mockImplementation(async () => new Response('x'))
  const rows = [
    [9, 5, 7, 8],
    [10, 11, 3, 3],
  ]
  await ask({ t: 'warm', key: 'close-JO', base: 'https://pictures.example/', rows }).work
  expect(get.mock.calls.map(c => c[0])).toEqual([
    'https://pictures.example/9/5/7.jpeg',
    'https://pictures.example/9/5/8.jpeg',
    'https://pictures.example/10/11/3.jpeg',
  ])
  expect(opened).toHaveBeenCalledWith('bykmap-close-1')
  expect(opened).not.toHaveBeenCalledWith('bykmap-keep-1')
  expect(ask({ t: 'left', keys: ['close-JO'] }).said().done).toEqual(['close-JO'])
})
