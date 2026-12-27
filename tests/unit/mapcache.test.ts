// What My MAP asks the browser to keep: pictures around the own goods and the own country, and the answers of the database.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { disk, fakeIndexedDb } from './support/fakeDisk'

interface Asked {
  t: string
  key: string
  urls: string[]
  base?: string
  rows?: number[][]
  lib: boolean
}
let asked: Asked[]
let fine: boolean
let answer: (e: { data: unknown }) => void
const load = () => import('@/infra/cache/mapcache')
/** The waiting time is over, and the service worker is there */
const settle = async () => {
  await vi.advanceTimersByTimeAsync(12_000)
  asked = asked.filter(a => a.t === 'warm') // without the first question how far it is
}
/** level/row/column of a picture */
const tile = (url: string) => url.split('/').slice(-3).join('/').replace('.jpeg', '')
const level = (url: string) => Number(tile(url).split('/')[0])

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetModules()
  disk.clear()
  asked = []
  fine = false
  const active = { postMessage: (m: Asked) => asked.push(m) }
  const addEventListener = (_: string, f: typeof answer) => (answer = f)
  const serviceWorker = { register: () => Promise.resolve(), ready: Promise.resolve({ active }), addEventListener }
  vi.stubGlobal('navigator', { serviceWorker })
  vi.stubGlobal('window', { isSecureContext: true, matchMedia: () => ({ matches: fine }) })
  vi.stubGlobal('document', { documentElement: { lang: 'ar' } })
  vi.stubGlobal('indexedDB', fakeIndexedDb())
})

describe('pictures', () => {
  it('the whole Earth is asked for once, and closer on a computer than in the browser of a phone', async () => {
    const phone = await load()
    phone.warmWorld()
    phone.warmWorld()
    await settle()
    expect(asked.map(a => a.key)).toEqual(['lib2', 'world7', 'detail6-7'])
    expect(asked[1].urls).toHaveLength(21845)
    vi.resetModules()
    asked = []
    fine = true
    ;(await load()).warmWorld()
    await settle()
    await vi.dynamicImportSettled()
    await vi.advanceTimersByTimeAsync(0)
    const close = asked.filter(a => a.key.startsWith('close-'))
    asked = asked.filter(a => !a.key.startsWith('close-'))
    expect(close.map(a => a.key.slice(6))).toEqual(['AE', 'JO', 'IT', 'SA', 'TR', 'IN', 'CN'])
    const has = (code: string, z: number, y: number, x: number) =>
      close.find(a => a.key === 'close-' + code)?.rows?.some(r => r[0] === z && r[1] === y && r[2] <= x && x <= r[3])
    // on the closest level, by the rule of the tile maps: ports are at the edge of a country
    expect(has('AE', 12, 1753, 2674)).toBe(true) // Jebel Ali
    expect(has('CN', 12, 1787, 3346)).toBe(true) // Hong Kong
    expect(has('CN', 12, 1673, 3430)).toBe(true) // Shanghai
    expect(has('IT', 12, 1482, 2149)).toBe(true) // Genoa
    expect(has('IT', 12, 0, 0)).toBe(false)
    expect(close[0].base).toMatch(/Landsat.*Level12\/$/)
    const count = close.flatMap(a => a.rows ?? []).reduce((n, r) => n + r[3] - r[2] + 1, 0)
    expect(count).toBeGreaterThan(330_000)
    expect(count).toBeLessThan(332_000)
    expect(asked.slice(3).map(a => [a.key, a.urls.length])).toEqual([
      ['world7-8', 65536],
      ['detail8', 65536],
      ['night7', 21845],
    ])
    expect(asked.at(-1)?.urls[0]).toMatch(/VIIRS_Black_Marble.*\/0\/0\/0\.png$/)
  })

  it('what the service worker did not finish is sent once more, until it is complete', async () => {
    ;(await load()).warmWorld()
    await settle()
    asked = []
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked).toEqual([{ t: 'left', keys: ['lib2', 'world7', 'detail6-7'] }])
    answer({ data: { t: 'left', done: ['lib2', 'detail6-7'], again: ['world7', 'unknown'] } })
    answer({ data: null })
    expect(asked).toHaveLength(2)
    expect(asked[1]).toMatchObject({ t: 'warm', key: 'world7', lib: false })
    expect(asked[1].urls).toHaveLength(21845)
    answer({ data: { t: 'left', done: ['world7'], again: [] } })
    await vi.advanceTimersByTimeAsync(180_000)
    expect(asked).toHaveLength(2)
  })

  it('says how far it is, of what there is to download and not of the storage limit', async () => {
    const { mapProgress, onMapProgress } = await import('@/infra/cache/mapProgress')
    const heard = vi.fn()
    const leave = onMapProgress(heard)
    ;(await load()).warmWorld()
    await settle()
    const rest = { t: 'left', again: [], rests: [] }
    answer({ data: { ...rest, done: ['lib2'] } }) // an older service worker does not say where it is
    expect(mapProgress()).toBeNull()
    answer({ data: { ...rest, done: ['lib2'], at: { world7: 21845, 'detail6-7': 0 } } })
    expect(mapProgress()).toEqual({ pct: 51, complete: false, busy: true })
    answer({ data: { ...rest, done: ['world7'], rests: ['detail6-7'], at: { 'detail6-7': 20480 } } })
    expect(mapProgress()).toEqual({ pct: 99, complete: false, busy: false })
    answer({ data: { ...rest, done: ['detail6-7'], at: {} } })
    expect(mapProgress()).toEqual({ pct: 100, complete: true, busy: false })
    expect(heard).toHaveBeenCalledTimes(3)
    leave()
  })

  it('around a place: nine pictures of each level, none twice, and a place without coordinates is left out', async () => {
    const { warmPoints } = await load()
    warmPoints([
      { lat: 31.2, lon: 29.9 },
      { lat: 31.2, lon: 29.9 },
      { lat: NaN, lon: 1 },
    ])
    await settle()
    expect(asked).toHaveLength(1)
    // levels 8 to 12, level 8 from two sources
    expect(asked[0].urls).toHaveLength(9 * 6)
    expect(new Set(asked[0].urls).size).toBe(9 * 6)
    // Alexandria on level 8, by the rule of the tile maps
    expect(asked[0].urls.map(tile)).toContain('8/104/149')
    warmPoints([{ lat: 31.2, lon: 29.9 }])
    warmPoints([])
    await settle()
    expect(asked).toHaveLength(1)
  })

  it('at the date line the pictures of the other side are taken, and at the pole none that do not exist', async () => {
    const { warmPoints } = await load()
    warmPoints([{ lat: 89, lon: 179.99 }])
    await settle()
    const eight = asked[0].urls.map(tile).filter(t => t.startsWith('8/'))
    expect(eight).toContain('8/0/0')
    expect(eight.every(t => t.split('/').every(n => Number(n) >= 0 && Number(n) < 256))).toBe(true)
  })

  it('a country is taken as close as there is room for, without the land beside it', async () => {
    const { warmCountry } = await load()
    const square: [number, number][] = [
      [25, 22],
      [35, 22],
      [35, 31],
      [25, 31],
    ]
    // a ring over the date line and one that is no surface are left out
    const line: [number, number][] = [
      [-179, 1],
      [179, 1],
      [179, 2],
    ]
    warmCountry('EG', [square, line, [[1, 1]]])
    warmCountry('EG', [square])
    warmCountry('', [square])
    warmCountry('XX', undefined)
    await settle()
    expect(asked).toHaveLength(1)
    expect(asked[0].key).toBe('home-EG-8000')
    expect(asked[0].urls.length).toBeGreaterThan(1000)
    expect(asked[0].urls.length).toBeLessThanOrEqual(8000)
    expect(Math.max(...asked[0].urls.map(level))).toBeLessThan(12)
    expect(asked[0].urls.map(tile)).not.toContain('8/0/0')
  })
})

describe('answers of the database', () => {
  const answers: { data: unknown; error: { message: string } | null }[] = []
  let user = 'one'
  const db = {
    rpc: () => new Promise(done => setTimeout(() => done(answers.shift()), 50)),
    auth: { getSession: () => Promise.resolve({ data: { session: user ? { user: { id: user } } : null } }) },
  } as unknown as Db
  const ask = async (early?: (d: unknown) => void) => {
    const { mapRpc } = await import('@/infra/cache/mapAnswers')
    const answer = mapRpc(db, 'fn_map_port_info', { p_code: 'EGALY' }, early)
    await settle()
    return answer
  }

  it('the kept answer is shown first, only to the person it belongs to; a refusal is not kept', async () => {
    user = 'one'
    answers.push({ data: 'first', error: null }, { data: null, error: { message: 'Down' } }, { data: 'x', error: null })
    const early = vi.fn()
    expect((await ask(early)).data).toBe('first')
    expect(early).not.toHaveBeenCalled()
    expect((await ask(early)).error?.message).toBe('Down')
    expect(early).toHaveBeenLastCalledWith('first')
    user = 'two'
    const other = vi.fn()
    await ask(other)
    expect(other).not.toHaveBeenCalled()
  })

  it('nothing is kept without a person, and signing out empties it', async () => {
    user = ''
    answers.push({ data: 'a', error: null }, { data: 'b', error: null })
    await ask()
    expect(disk.get('byk-map')?.size ?? 0).toBe(0)
    user = 'one'
    await ask()
    expect(disk.get('byk-map')?.size).toBe(1)
    const cleared = import('@/infra/cache/mapAnswers').then(m => m.clearMapData())
    await settle()
    await cleared
    expect(disk.get('byk-map')?.size).toBe(0)
  })
})
