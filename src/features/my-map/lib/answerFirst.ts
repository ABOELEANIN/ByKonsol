import type { CesiumWidget } from './cesium-types'

const PRESSES = ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup']

/** After a press or a key the globe leaves out one picture of its own, so that what was asked for (a card, a letter, a button
 *  that lights up) is on the screen before the next picture of the Earth, which takes long without a strong graphics card.
 *  Gives back the function that ends it. */
export function answerFirst(widget: Pick<CesiumWidget, 'useDefaultRenderLoop'>) {
  let waiting = false
  let ended = false
  const hold = () => {
    // off already: the globe itself stopped after an error, and stays so
    if (waiting || !widget.useDefaultRenderLoop) return
    waiting = true
    widget.useDefaultRenderLoop = false
    const goOn = () => {
      if (!waiting) return
      waiting = false
      window.clearTimeout(late)
      if (!ended) widget.useDefaultRenderLoop = true
    }
    // a hidden page draws no pictures: the timer goes on in its place
    const late = window.setTimeout(goOn, 1000)
    requestAnimationFrame(() => window.setTimeout(goOn, 0))
  }
  PRESSES.forEach(p => window.addEventListener(p, hold, true))
  return () => {
    ended = true
    PRESSES.forEach(p => window.removeEventListener(p, hold, true))
  }
}
