// The reading direction of the page. Styles need nothing from here: write them with start and end (docs/adr/0018-reading-direction.md).
// This is for code that works with places on the screen: where the pointer is, how far something is dragged, which arrow key.

export const isRtl = () => typeof document !== 'undefined' && document.documentElement.dir === 'rtl'

/** 1 when "further" is to the right, -1 when it is to the left */
export const forward = () => (isRtl() ? -1 : 1)
