// Runs a hook the way a screen does, without the screen. The test file asks for jsdom in its first line.
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

/** `now.is` is what the hook answered last; `does` waits until everything that follows from an action has happened. */
export async function screenOf<T>(hook: () => T) {
  const now = {} as { is: T }
  const root = createRoot(document.createElement('div'))
  const Screen = () => {
    now.is = hook()
    return null
  }
  await act(async () => root.render(createElement(Screen)))
  const does = async (what: (hook: T) => unknown) => {
    let result: unknown
    await act(async () => {
      result = await what(now.is)
    })
    return result
  }
  return { now, does, leave: () => act(async () => root.unmount()) }
}
