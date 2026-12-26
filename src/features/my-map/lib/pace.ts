// My MAP close-up: how often it is drawn. Without a strong graphics card one picture can take half a second. Drawn one
// after the other, a click on a button would wait for many pictures, so then the page gets a rest after each of them.

/** A picture that takes longer than this (milliseconds) is slow */
const SLOW = 80
/** Quick enough to draw the shadows again for every picture */
const QUICK = 35
const LONGEST_REST = 1500

export class Pace {
  private before = 0
  private drawn = 0
  /** The longest wait of the page after the last picture, and after the two before it */
  private wait = 0
  private waits = [0, 0]

  /** How long a picture takes, when two in a row were slow; one hiccup, such as a model that arrives, does not count */
  get slow() {
    const cost = Math.min(...this.waits)
    return cost > SLOW ? cost : 0
  }

  /** Are the shadows drawn again for every picture? A slow device draws them once, until its pictures are really quick */
  shadows(now: boolean) {
    if (this.slow) return false
    return now || Math.max(...this.waits) < QUICK
  }

  /** Asked at every turn of the page: is it time for the next picture? */
  due(now: number) {
    this.wait = Math.max(this.wait, now - (this.before || now))
    this.before = now
    if (now - this.drawn < Math.min(LONGEST_REST, 2 * Math.max(this.slow, this.slow && this.wait))) return false
    this.waits = [this.waits[1], this.wait]
    this.wait = 0
    this.drawn = now
    return true
  }

  /** Nothing was drawn for a while: a page in the background, or no close-up */
  pause() {
    this.before = 0
  }
}
