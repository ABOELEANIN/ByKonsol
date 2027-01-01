// Shows one part of a screen and uses it the way a person does. The test file asks for jsdom in its first line.
import { act, createElement, type FunctionComponent } from 'react'
import { createRoot } from 'react-dom/client'
import { vi } from 'vitest'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

type Box = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const named = (el: Element) => el.getAttribute('aria-label') || el.textContent?.trim() || ''

export async function partOf<P extends object>(part: FunctionComponent<P>, props: P) {
  const at = document.body.appendChild(document.createElement('div'))
  const root = createRoot(at)
  const show = (next: P) => act(async () => root.render(createElement(part, next)))
  await show(props)
  const all = <T extends Element>(what: string) => [...at.querySelectorAll<T>(what)]
  const button = (name: string) => all<HTMLButtonElement>('button').find(b => named(b) === name)
  const type = async (value: string, what: string) => {
    const [box] = all<Box>(what)
    if (!box) throw new Error(`No box "${what}"`)
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value')?.set
    await act(async () => {
      set?.call(box, value)
      box.dispatchEvent(new Event(box.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    })
  }
  /** The box in the field with this heading. */
  const box = (heading: string) => {
    const label = (b: Box) => document.getElementById(b.getAttribute('aria-labelledby') || '')?.textContent
    const found = all<Box>('input,select,textarea').find(b => label(b)?.startsWith(heading))
    if (!found) throw new Error(`No field "${heading}"`)
    return found
  }
  return {
    at,
    box,
    /** Fills in the field with this heading. */
    fill: (heading: string, value: string) =>
      type(value, `[aria-labelledby="${box(heading).getAttribute('aria-labelledby')}"]`),
    show,
    button,
    text: () => at.textContent || '',
    /** Presses the button of this name, or the box to tick with this text beside it. */
    press: async (name: string) => {
      const target =
        button(name) ??
        all('label')
          .find(l => named(l).startsWith(name))
          ?.querySelector<HTMLInputElement>('input')
      if (!target) throw new Error(`No button "${name}"`)
      await act(async () => target.click())
      // a part of the screen that is fetched only when somebody opens it
      await act(() => vi.dynamicImportSettled())
    },
    /** Opens every folded part of the screen. */
    unfold: async () => {
      const folded = () => button('EXPAND') ?? all<HTMLButtonElement>('button[aria-expanded=false]')[0]
      for (let next = folded(); next; next = folded()) await act(async () => next.click())
    },
    /** Types into a box, or chooses in a list; the first one unless another is given. */
    type: (value: string, what = 'input:not([type=checkbox]),textarea,select') => type(value, what),
    leave: async () => {
      await act(async () => root.unmount())
      at.remove()
    },
  }
}
