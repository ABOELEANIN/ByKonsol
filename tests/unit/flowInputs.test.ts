// @vitest-environment jsdom
// The inputs of a workflow box: rules, chips, and the text field that offers the data of earlier steps.
import { act, createElement, useState, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { ago, Chips, Rules, VarInput } from '@/features/flows/components/flowShared'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})
const all = <T extends HTMLElement>(css: string) => Array.from(document.querySelectorAll<T>(css))
const button = (text: string) => all('button').find(b => b.textContent?.includes(text) || b.title.includes(text))!
const press = (el: HTMLElement) => act(() => el.click())
function show(el: ReturnType<typeof createElement>) {
  const at = document.body.appendChild(document.createElement('div'))
  act(() => createRoot(at).render(el))
}
/** Types the way a browser does: the value with the caret behind it. */
function type(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!
  act(() => {
    own.set!.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('says how long ago something was', () => {
  vi.useFakeTimers({ now: new Date('2026-12-23T12:00:00Z') })
  const at = (time: string) => ago(`2026-12-${time}Z`)
  expect([at('23T11:59:30'), at('23T11:15:00'), at('23T03:00:00'), at('22T10:00:00')]).toEqual([
    ...['just now', '45 min ago', '9 h ago', 'yesterday'],
  ])
  expect(at('01T10:00:00')).toContain('2026')
})

it('a chip is switched on and off', () => {
  const set = vi.fn()
  const items = ['a', 'b'].map(id => ({ id, name: `Desk ${id}` }))
  show(createElement(Chips, { items, value: ['a'], set }))
  press(button('Desk b'))
  press(button('Desk a'))
  expect(set.mock.calls).toEqual([[['a', 'b']], [[]]])
})

it('DATA puts a value of an earlier step where the caret is, also after typing {{', () => {
  const seen = { value: 'Ref:  end' }
  const groups = [
    { title: 'Shipment', items: [{ token: 'shipment.reference', label: 'Reference' }] },
    { title: 'Trigger', items: [{ token: 'trigger.port', label: 'Port' }] },
  ]
  const Screen = () => {
    const [value, onChange] = useState(seen.value)
    seen.value = value
    return createElement(VarInput, { value, onChange, groups } as unknown as ComponentProps<typeof VarInput>)
  }
  show(createElement(Screen))
  const field = all<HTMLInputElement>('input')[0]
  const options = () => all('[role="option"]').length
  field.setSelectionRange(5, 5)
  press(button('Insert data'))
  expect(options()).toBe(2)
  press(all('[role="option"]')[0])
  expect(seen.value).toBe('Ref: {{shipment.reference}} end')
  expect(options()).toBe(0)

  type(field, 'Port {{ por')
  expect(options()).toBe(1)
  press(all('[role="option"]')[0])
  expect(seen.value).toBe('Port {{trigger.port}}')

  type(field, '{{nothing')
  expect(document.body.textContent).toContain('Nothing matches “nothing”.')
  act(() => void document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
  expect(document.body.textContent).not.toContain('Nothing matches')
})

it('a rule is added, changed and taken away', () => {
  const setRules = vi.fn()
  const base = { setRules, match: 'ALL', setMatch: vi.fn(), yesText: 'YES when' }
  const steps = [{ id: 's1', name: 'Booking' }]
  const fields = [{ step_id: 's1', field_key: 'weight', label: 'Weight', field_type: 'NUMBER' }]
  const rule = { step_id: 's1', field_key: 'weight', op: 'gt', value: '5' }
  const p = { ...base, steps, fields, rules: [rule] } as unknown as ComponentProps<typeof Rules>
  show(createElement(Rules, p))
  type(all<HTMLInputElement>('input[placeholder^="Value"]')[0], '500')
  expect(setRules).toHaveBeenLastCalledWith([{ ...rule, value: '500' }])
  press(button('ADD'))
  expect(setRules).toHaveBeenLastCalledWith([rule, { step_id: '', field_key: '', op: 'gt', value: '' }])
  press(all('button').find(b => /×|✕|REMOVE/.test(b.textContent || ''))!)
  expect(setRules).toHaveBeenLastCalledWith([])
})
