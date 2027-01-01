// @vitest-environment jsdom
// MY ACCOUNT SETTINGS (docs/adr/0130): which nested cards this person sees.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { MyAccount } from '@/features/account/components/MyAccount'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
})
const parts = [
  { id: 'time-zone', name: 'Time zone', card: 'zone card' },
  { id: 'documents', name: 'Documents', note: 'Only from here.', card: 'paper card' },
]

it('a tick hides or shows one card, is kept for the person, and stays as it was when the server refuses', async () => {
  const part = await partOf(MyAccount, { user: 'u1', hidden: ['time-zone'], parts, children: 'who' })
  await part.unfold()
  const tick = (name: string) =>
    act(async () => part.at.querySelector<HTMLElement>(`[role=switch][aria-label="${name}"]`)?.click())
  expect(part.text()).toMatch(/who.*Only from here\..*paper card/)
  expect(part.text()).not.toContain('zone card')
  await tick('Time zone')
  expect(part.text()).toContain('zone card')
  expect(server.last('ui_table_layouts', 'upsert')).toMatchObject({
    ...{ user_id: 'u1', table_key: '_settings', pref: { hidden: [] } },
  })
  await tick('Documents')
  expect(part.text()).not.toContain('paper card')
  expect(server.last('ui_table_layouts', 'upsert')).toMatchObject({ pref: { hidden: ['documents'] } })
  server.answers['ui_table_layouts.upsert'] = { error: { message: 'Not allowed' } }
  await tick('Documents')
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).not.toContain('paper card')
  await part.leave()
})
