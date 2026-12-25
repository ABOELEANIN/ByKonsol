// Arrows in a text that is read from right to left: "OPEN →" points forward, which is to the left there.

const ARABIC = /[\u0600-\u06ff]/
const TURNED: Record<string, string> = { '→': '←', '←': '→', '▸': '◂', '◂': '▸' }
const turn = (signs: string) => signs.replace(/[→←▸◂]/g, sign => TURNED[sign])
const LEAD = /^[^\p{L}\p{N}]*/u
const TAIL = /[^\p{L}\p{N}]*$/u
const LETTER = /\p{L}/gu

/** A → between two Latin words stays: the browser writes such a piece from left to right. */
function turnBetween(text: string) {
  return text.replace(/→/g, (sign, at: number) => {
    const before = text.slice(0, at).match(LETTER)?.at(-1)
    const after = text.slice(at).match(LETTER)?.[0]
    return ARABIC.test(`${before ?? ''}${after ?? ''}`) ? '←' : sign
  })
}

/** `shown` is the text for the screen, made from `source`. A text that was typed in Arabic keeps its own arrows. */
export function turnArrows(source: string, shown: string): string {
  if (!/[→←▸◂]/.test(shown) || ARABIC.test(source) || !/\p{L}/u.test(shown)) return shown
  const lead = shown.match(LEAD)?.[0] ?? ''
  const tail = shown.slice(lead.length).match(TAIL)?.[0] ?? ''
  const core = shown.slice(lead.length, shown.length - tail.length)
  return turn(lead) + turnBetween(core) + turn(tail)
}
