// @vitest-environment jsdom
// The form builder: fields added, ordered, changed and saved for one step of a workflow.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import FormBuilder from '@/features/flows/components/FormBuilder'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const onSaved = vi.fn()
const onClose = vi.fn()
const saved = (field_key: string, label: string, field_type: string, more = {}) => ({
  ...{ field_key, label, field_type, is_required: false, section_name: '', default_value: null, options: null },
  ...{ position: 1, master_data_table: null, layout: null, save_to: null, ...more },
})
beforeEach(() => {
  server = fakeDb({
    step_form_fields: [saved('vessel', 'Vessel', 'TEXT'), saved('weight', 'Weight', 'NUMBER')],
    'rpc.fn_form_save_targets': [
      { std_field: 'vessel_name', target: 'leg', detail: null, description: 'Name of the vessel', aliases: ['vessel'] },
    ],
    'rpc.fn_save_step_form': 3,
  })
  backend.is = server.db
  onSaved.mockClear()
  onClose.mockClear()
})
afterEach(async () => {
  await page.leave()
  vi.restoreAllMocks()
})
const open = async () => {
  page = await partOf(FormBuilder, { stepId: 's1', stepName: 'Booking', accent: '#38BDF8', onClose, onSaved })
}
type Saved = { p_step: string; p_fields: { field_key: string; label: string; field_type: string }[] }
const sent = () => server.last('rpc.fn_save_step_form', 'call') as Saved
const labels = () => sent().p_fields.map(f => f.label)
const pick = (name: string) =>
  act(async () => page.at.querySelector<HTMLButtonElement>(`button[title="${name}"]`)?.click())
const drag = (type: string) =>
  Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { setData: () => {} } })
const fire = (on: Element | undefined, type: string) => act(async () => void on?.dispatchEvent(drag(type)))
const cards = () => [...page.at.querySelectorAll('[draggable][role=button]')]
const zones = () => [...page.at.querySelectorAll<HTMLElement>('div')].filter(d => /^(6|14)px$/.test(d.style.height))

it('fields are moved, removed and saved in their new order', async () => {
  await open()
  expect(page.text()).toContain('2 FIELDS')
  expect(page.text()).toContain('→ Name of the vessel')
  expect(page.button('SAVED')?.disabled).toBe(true)
  await page.press('Move down')
  await page.press('SAVE FORM')
  expect(labels()).toEqual(['Weight', 'Vessel'])
  expect(onSaved).toHaveBeenCalledWith(3)
  await page.press('Remove field')
  await page.press('SAVE FORM')
  expect(labels()).toEqual(['Vessel'])
})

it('a field is dragged from the list, or to another place', async () => {
  await open()
  const kinds = [...page.at.querySelectorAll('button[draggable]')]
  await fire(kinds[0], 'dragstart')
  await fire(zones()[1], 'dragover')
  await fire(zones()[1], 'drop')
  expect(page.text()).toContain('3 FIELDS')
  await fire(cards()[2], 'dragstart')
  await fire(zones()[0], 'drop')
  await page.press('SAVE FORM')
  expect(labels()[0]).toBe('Weight')
  expect(labels().at(-2)).toBe('Vessel')
})

it('an empty form takes its first field, and one with a mistake is not saved', async () => {
  server.answers.step_form_fields = []
  await open()
  expect(page.text()).toContain('DROP A FIELD HERE')
  await act(async () => page.at.querySelector<HTMLButtonElement>('button[draggable]')?.click())
  await page.type('', 'input[type=text],input:not([type])')
  await page.press('SAVE FORM')
  expect(server.last('rpc.fn_save_step_form', 'call')).toBeUndefined()
  expect(onSaved).not.toHaveBeenCalled()
  expect(page.text()).toContain('A field has no label')
})

it('a form that cannot be read is not built on; a refused save tells why and keeps the changes', async () => {
  server.answers.step_form_fields = { error: { message: 'Not allowed' } }
  await open()
  expect(page.text()).toContain('Not allowed')
  expect(page.text()).not.toContain('DROP A FIELD HERE')
  server.answers.step_form_fields = [saved('vessel', 'Vessel', 'TEXT')]
  await page.press('TRY AGAIN')
  server.answers['rpc.fn_save_step_form'] = { error: { message: 'Somebody else is editing' } }
  await page.press('Remove field')
  await page.press('SAVE FORM')
  expect(page.text()).toContain('Somebody else is editing')
  expect(onSaved).not.toHaveBeenCalled()
  expect(page.button('SAVE FORM')?.disabled).toBe(false)
})

it('closing asks first when something was changed', async () => {
  await open()
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await page.press('CLOSE')
  expect(ask).not.toHaveBeenCalled()
  expect(onClose).toHaveBeenCalledTimes(1)
  await pick('Remove field')
  await page.press('CLOSE')
  expect(onClose).toHaveBeenCalledTimes(1)
  ask.mockReturnValue(true)
  await page.press('CLOSE')
  expect(onClose).toHaveBeenCalledTimes(2)
})

it('every kind of field has its own settings, and is shown in the preview', async () => {
  server.answers.step_form_fields = []
  await open()
  for (const kind of [...page.at.querySelectorAll<HTMLButtonElement>('button[draggable]')])
    await act(async () => kind.click())
  for (const card of cards() as HTMLElement[]) await act(async () => card.click())
  const count = cards().length
  expect(page.text()).toContain(`${count} FIELDS`)
  await page.press('PREVIEW')
  expect(page.text()).not.toContain('DRAG ⠿ TO REORDER')
  await page.press('BUILD')
  expect(cards()).toHaveLength(count)
})
