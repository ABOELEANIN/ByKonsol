// @vitest-environment jsdom
// The line under the name in the side menu: how much is kept on this device, and how far the download is.
import { expect, it, vi } from 'vitest'
import CacheSize from '@/shared/ui/CacheSize'
import { tellMapProgress } from '@/infra/cache/mapProgress'
import { act } from 'react'
import { partOf } from './support/part'

it('a finished download says so, whatever the storage limit is', async () => {
  vi.stubGlobal('navigator', { storage: { estimate: async () => ({ usage: 1.8 * 1024 ** 3, quota: 12e9 }) } })
  const part = await partOf(CacheSize, {})
  expect(part.text()).toBe('Saved on this device1.80 GB') // nothing asked for: no percent
  const set = { total: 200, at: 50, done: false, rests: false }
  await act(async () => tellMapProgress([set]))
  expect(part.text()).toBe('Downloading1.80 GB · 25%')
  await act(async () => tellMapProgress([{ ...set, rests: true }]))
  expect(part.text()).toBe('Saved on this device1.80 GB · 25%')
  await act(async () => tellMapProgress([{ ...set, done: true }]))
  expect(part.text()).toBe('Saved on this device1.80 GB · All downloaded ✓')
  await part.leave()
})
