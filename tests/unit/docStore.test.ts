// @vitest-environment jsdom
// Document settings: reading, saving and copying, and what happens when an answer is refused or comes late.
import { beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { useDocStore } from '@/features/documents/hooks/useDocStore'

const COS = [
  { id: 'nile', name: 'Nile' },
  { id: 'delta', name: 'Delta' },
]
const NO = { error: { message: 'Not allowed' } }
const settingsOf = (id: string) => ({ organization_id: id, can_edit: true, settings: { paper: 'A4' } })
beforeEach(() => void vi.restoreAllMocks())

async function store(given: Record<string, unknown> = {}) {
  const fake = fakeDb({
    'rpc.fn_doc_settings_companies': COS,
    'rpc.fn_doc_settings_get': (c: { value: unknown }) => settingsOf((c.value as { p_company: string }).p_company),
    'rpc.fn_doc_settings_save': (c: { value: unknown }) => settingsOf((c.value as { p_company: string }).p_company),
    ...given,
  })
  client.db = fake.db
  const asked = (name: string) => fake.calls.filter(c => c.on === `rpc.${name}`).map(c => c.value)
  return { ...(await screenOf(useDocStore)), asked, answers: fake.answers }
}

it('opens the first organization, saves a change and sends new names to the translators', async () => {
  const { now, does, asked } = await store()
  expect(now.is.co).toBe('nile')
  expect(now.is.canEdit).toBe(true)
  expect(now.is.others.map(c => c.id)).toEqual(['delta'])
  await does(h => h.draft.setTEdit({ mode: 'add', text: '  Gate   pass ' }))
  await does(h => h.draft.applyTEdit())
  expect(now.is.draft.dirty).toBe(true)
  await does(h => h.save())
  expect(now.is.ok).toBe('Document settings saved')
  expect(now.is.draft.dirty).toBe(false)
  expect(asked('fn_doc_settings_save')).toMatchObject([{ p_company: 'nile' }])
  expect(asked('fn_ui_queue')).toEqual([{ p_texts: ['Gate pass'] }])
})

it('a refused save keeps the change and says why', async () => {
  const { now, does } = await store({ 'rpc.fn_doc_settings_save': NO })
  await does(h => h.draft.setTop({ orient: 'landscape' }))
  await does(h => h.save())
  expect(now.is.msg).toBe('Not allowed')
  expect(now.is.ok).toBe('')
  expect(now.is.draft.dirty).toBe(true)
  expect(now.is.draft.s.orient).toBe('landscape')
})

it('copies only what is saved, and closes the list when it is copied', async () => {
  const { now, does, asked, answers } = await store()
  await does(h => h.copy())
  await does(h => h.setCopyTo(new Set(['delta'])))
  await does(h => h.draft.setTop({ orient: 'landscape' }))
  await does(h => h.copy())
  expect(now.is.msg).toBe('Save the settings first')
  await does(h => h.save())
  answers['rpc.fn_doc_settings_copy'] = NO
  await does(h => h.copy())
  expect(now.is.msg).toBe('Not allowed')
  expect(now.is.copyTo?.size).toBe(1)
  answers['rpc.fn_doc_settings_copy'] = 1
  await does(h => h.copy())
  expect(now.is.ok).toBe('Settings copied')
  expect(now.is.copyTo).toBeNull()
  expect(asked('fn_doc_settings_copy').at(-1)).toEqual({ p_from: 'nile', p_to: ['delta'] })
})

it('unreadable settings can be asked for again; nothing can be edited until they are there', async () => {
  const { now, does, answers } = await store({ 'rpc.fn_doc_settings_companies': NO })
  expect(now.is.cos).toBeNull()
  answers['rpc.fn_doc_settings_companies'] = COS
  const get = answers['rpc.fn_doc_settings_get']
  answers['rpc.fn_doc_settings_get'] = null
  await does(h => h.again())
  expect(now.is.msg).toBe('Something went wrong. Please try again.')
  expect(now.is.canEdit).toBe(false)
  answers['rpc.fn_doc_settings_get'] = get
  await does(h => h.again())
  expect(now.is.msg).toBe('')
  expect(now.is.canEdit).toBe(true)
})
