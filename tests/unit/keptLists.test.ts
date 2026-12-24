// @vitest-environment jsdom
// Lists that are read once and kept: a reading that failed is not kept, the next one asks again.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const client = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
beforeEach(() => void vi.resetModules())

it('currencies that could not be read are told in the list, and read again when it is opened', async () => {
  const server = fakeDb({ currencies: { error: { message: 'Failed to fetch' } } })
  client.db = server.db
  const { default: CurrencySelect } = await import('@/shared/ui/CurrencySelect')
  const part = await partOf(CurrencySelect, { value: 'XAF', onChange: vi.fn() })
  expect(part.text()).toContain('XAF')
  expect(part.at.querySelector('option[disabled]')).not.toBeNull()
  server.answers.currencies = [
    { code: 'EGP ', name: 'Egyptian Pound' },
    { code: 'XAF', name: null },
  ]
  await act(async () => part.at.querySelector('select')?.focus())
  expect(part.at.querySelector('option[disabled]')).toBeNull()
  expect(part.at.querySelector('optgroup[label=Common]')?.textContent).toBe('EGP · Egyptian Pound')
  await part.leave()

  const reads = server.calls.length
  const again = await partOf(CurrencySelect, { value: '', onChange: vi.fn() })
  expect(again.text()).toContain('Egyptian Pound')
  expect(server.calls).toHaveLength(reads)
  await again.leave()
})

it('the organization of the signed-in person: not read is not the same as none', async () => {
  const { getTenantId } = await import('@/infra/session/tenantClient')
  client.db = fakeDb({}).db
  await expect(getTenantId()).rejects.toThrow('Not signed in')
  client.db = fakeDb({ users: { error: { message: 'Failed to fetch' } } }, { id: 'u1' }).db
  await expect(getTenantId()).rejects.toThrow('Failed to fetch')
  client.db = fakeDb({ users: [] }, { id: 'u1' }).db
  await expect(getTenantId()).rejects.toThrow('not linked to an organization')
  client.db = fakeDb({ users: { tenant_id: 'c1' } }, { id: 'u1' }).db
  await expect(getTenantId()).resolves.toBe('c1')
})
