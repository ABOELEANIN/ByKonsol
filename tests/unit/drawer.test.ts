// @vitest-environment jsdom
// The window on the right side of a screen: a click beside it closes it, but what was typed is not thrown away without a question.
import { createElement } from 'react'
import { expect, it, vi } from 'vitest'
import { Drawer } from '@/shared/ui/kit'
import { partOf } from './support/part'

it('a click beside a window asks only when something was typed in it', async () => {
  const sure = vi.spyOn(window, 'confirm').mockReturnValue(false)
  const onClose = vi.fn()
  const box = createElement('input', { key: 'box' })
  const props = { open: true, onClose, title: 'NEW ORDER', children: box }
  const part = await partOf(Drawer, props)
  const beside = () => (part.at.querySelector('[aria-hidden=true]') as HTMLElement).click()
  beside()
  expect([sure.mock.calls.length, onClose.mock.calls.length]).toEqual([0, 1])

  await part.type('12 tons')
  beside()
  expect([sure.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 1])
  sure.mockReturnValue(true)
  beside()
  expect(onClose).toHaveBeenCalledTimes(2)

  // the next time it opens nothing is typed yet
  await part.show({ ...props, open: false })
  await part.show(props)
  sure.mockClear()
  beside()
  expect(sure).not.toHaveBeenCalled()
  await part.leave()
})
