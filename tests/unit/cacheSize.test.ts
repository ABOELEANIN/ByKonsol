// @vitest-environment jsdom
// The line under the name in the side menu: how much is kept on this device, and how far the download is.
import { expect, it, vi } from 'vitest'
import CacheSize from '@/shared/ui/CacheSize'
import { tellMapProgress } from '@/infra/cache/mapProgress'
import { act } from 'react'
import { partOf } from './support/part'

it('shows what is kept of the 8 GB, and in words whether the download is finished', async () => {
  vi.stubGlobal('navigator', { storage: { estimate: async () => ({ usage: 1.8 * 1024 ** 3, quota: 12e9 }) } })
  const part = await partOf(CacheSize, {})
  expect(part.text()).toBe('Saved on this device1.80 GB / 8 GB · 23%') // nothing asked for
  const set = { total: 200, at: 50, done: false, rests: false }
  await act(async () => tellMapProgress([set]))
  expect(part.text()).toBe('Downloading1.80 GB / 8 GB · 23%')
  expect(part.at.querySelector('[title]')?.getAttribute('title')).toBe('Downloading · 25%')
  await act(async () => tellMapProgress([{ ...set, rests: true }]))
  expect(part.text()).toBe('Saved on this device1.80 GB / 8 GB · 23%')
  await act(async () => tellMapProgress([{ ...set, done: true }]))
  expect(part.text()).toBe('All downloaded ✓1.80 GB / 8 GB · 23%')
  await part.leave()
})
