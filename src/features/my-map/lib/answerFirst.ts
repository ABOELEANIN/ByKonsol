import type { CesiumWidget } from './cesium-types'

const PRESSES = ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup']
/** A picture that takes this long (milliseconds) means a computer without a strong graphics card */
const SLOW = 250
/** The longest pause after such a picture */
const PAUSE = 250

type Widget = Pick<CesiumWidget, 'useDefaultRenderLoop'> & { scene: Pick<CesiumWidget['scene'], 'postRender'> }

/** The globe must not keep the rest of the page waiting. After a press or a key it leaves out one picture, so that what was asked
 *  for (a card, a letter, a button that lights up) is on the screen before the next picture of the Earth. Where a picture takes
 *  long it rests after each one: else its pictures follow each other without a gap, and the list of shipments stays on "Loading…".
 *  Gives back the function that ends it. */
export function answerFirst(widget: Widget) {
  let resting = false
  let ended = false
  /** Stops the pictures; the answer lets them go on. Null where they stand still already, also after an error of the globe */
  const rest = () => {
    if (ended || resting || !widget.useDefaultRenderLoop) return null
    resting = true
    widget.useDefaultRenderLoop = false
    return () => {
      if (!resting) return
      resting = false
      if (!ended) widget.useDefaultRenderLoop = true
    }
  }
  const pressed = () => {
    const goOn = rest()
    if (!goOn) return
    // a hidden page draws no pictures: the timer goes on in its place
    window.setTimeout(goOn, 1000)
    requestAnimationFrame(() => window.setTimeout(goOn, 0))
  }
  // the browser comes back to us only when the picture is finished
  const drawn = () => {
    const from = performance.now()
    requestAnimationFrame(() => {
      const took = performance.now() - from
      const goOn = took > SLOW && rest()
      if (goOn) window.setTimeout(goOn, Math.min(took / 2, PAUSE))
    })
  }
  PRESSES.forEach(p => window.addEventListener(p, pressed, true))
  widget.scene.postRender.addEventListener(drawn)
  return () => {
    ended = true
    PRESSES.forEach(p => window.removeEventListener(p, pressed, true))
    widget.scene.postRender.removeEventListener(drawn)
  }
}
