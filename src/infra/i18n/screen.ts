// Translates what is on the page, and keeps it so while the page changes. The words people read stay in the document: each text
// that was changed is kept with the one it replaced, to put it back when the language changes.

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT', 'KBD'])
// `label` is the heading of a group of choices in a list (optgroup)
const ATTRS = ['placeholder', 'title', 'aria-label', 'label']

function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName.toUpperCase())) return true
    if ((e as HTMLElement).isContentEditable) return true
  }
  return false
}

/** Data: it is not translated, but the names of organizations in it get their sign (partnerAreas.ts) */
const isData = (el: Element | null) => !!el?.closest('[translate="no"], .notranslate')

/** The words on such a button stand in its value */
const hasButtonText = (el: Element) =>
  el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test((el as HTMLInputElement).type)

/** `show` gives a text in the language of the viewer, `showData` what is shown of a text that is not translated */
export function screenTexts(show: (text: string) => string, showData: (text: string) => string = text => text) {
  const shownIn = (el: Element | null, text: string) => (isData(el) ? showData(text) : show(text))
  const texts = new Map<Text, { o: string; t: string }>()
  const attrs = new Map<Element, Record<string, { o: string; t: string }>>()
  let obs: MutationObserver | null = null

  const doText = (n: Text) => {
    const v = n.nodeValue || ''
    const rec = texts.get(n)
    if (rec && v === rec.t) return
    if (skipped(n.parentElement)) return
    const t = shownIn(n.parentElement, v)
    if (t !== v) {
      texts.set(n, { o: v, t })
      n.nodeValue = t
    } else if (rec) texts.delete(n)
  }
  const doAttr = (el: Element, a: string) => {
    const v = el.getAttribute(a)
    if (!v) return
    const rec = attrs.get(el)?.[a]
    if (rec && v === rec.t) return
    const t = shownIn(el, v)
    if (t !== v) {
      const r = attrs.get(el) || {}
      r[a] = { o: v, t }
      attrs.set(el, r)
      el.setAttribute(a, t)
    }
  }
  const doEl = (el: Element) => {
    if (skipped(el)) return
    for (const a of ATTRS) if (el.hasAttribute(a)) doAttr(el, a)
    if (hasButtonText(el)) doAttr(el, 'value')
  }
  const walk = (root: Node) => {
    if (root.nodeType === 3) {
      doText(root as Text)
      return
    }
    if (root.nodeType !== 1) return
    const el = root as Element
    if (skipped(el)) return
    doEl(el)
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    let n = w.nextNode()
    while (n) {
      if (n.nodeType === 3) doText(n as Text)
      else doEl(n as Element)
      n = w.nextNode()
    }
  }

  const observe = () => {
    obs = new MutationObserver(list => {
      for (const mu of list) {
        if (mu.type === 'characterData') doText(mu.target as Text)
        else if (mu.type === 'attributes' && mu.attributeName) {
          const el = mu.target as Element
          if (mu.attributeName === 'value' && !hasButtonText(el)) continue
          if (!skipped(el)) doAttr(el, mu.attributeName)
        } else mu.addedNodes.forEach(walk)
      }
      if (texts.size > 20000)
        texts.forEach((_, n) => {
          if (!n.isConnected) texts.delete(n)
        })
    })
    obs.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS, 'value'],
    })
  }
  /** New translations, and corrections from the database, also replace texts that are shown already */
  const refresh = () => {
    texts.forEach((r, n) => {
      if (n.isConnected && n.nodeValue === r.t) {
        const t = shownIn(n.parentElement, r.o)
        if (t !== r.t) {
          r.t = t
          n.nodeValue = t
        }
      }
    })
    attrs.forEach((rec, el) => {
      for (const [a, v] of Object.entries(rec))
        if (el.getAttribute(a) === v.t) {
          const t = shownIn(el, v.o)
          if (t !== v.t) {
            v.t = t
            el.setAttribute(a, t)
          }
        }
    })
    walk(document.body)
  }
  return {
    start: () => {
      walk(document.body)
      observe()
    },
    refresh,
    /** Stops, and puts back the texts as they were */
    stop: () => {
      obs?.disconnect()
      texts.forEach((r, n) => {
        if (n.isConnected && n.nodeValue === r.t) n.nodeValue = r.o
      })
      attrs.forEach((r, el) => {
        for (const [a, v] of Object.entries(r)) if (el.getAttribute(a) === v.t) el.setAttribute(a, v.o)
      })
    },
  }
}
