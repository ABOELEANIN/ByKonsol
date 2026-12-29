'use client'
// Applies the user's appearance (theme, text size, font) on every page. Called once by the side menu.
// Theme colours are CSS variables (--byk-*). Many screens still write the three brand colours as hex in
// inline styles, so those are rewritten to the theme's accents as they appear (style / fill / stroke).
// Nothing here calls .click(): the app's automation check would sign the user out.
import { useEffect } from 'react'
import { apFromAccount, apGet, apSave, apSetLocal, AP_CSS_KEY, type Ap } from '../data/store'
import { textColorCss } from './textColors'
import { DEFAULT_DARK, DEFAULT_LIGHT, findTheme, hexRgb, OCEAN, PRESETS, themeCss, type ThemeDef } from './themes'

export const AP_FONTS: Record<string, [string, string]> = {
  poppins: ['POPPINS', '"Poppins",sans-serif'],
  system: ['SYSTEM', 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif'],
  arial: ['ARIAL', 'Arial,Helvetica,sans-serif'],
  georgia: ['GEORGIA', 'Georgia,"Times New Roman",serif'],
}
export const AP_SIZES: [number, string][] = [
  [90, 'SMALL'],
  [100, 'NORMAL'],
  [112, 'LARGE'],
  [125, 'EXTRA LARGE'],
]

const prefersLight = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: light)').matches

/** The theme a saved appearance stands for. */
export function resolveTheme(ap: Ap): ThemeDef {
  const id = ap.theme === 'system' ? (prefersLight() ? DEFAULT_LIGHT : DEFAULT_DARK) : ap.theme
  return findTheme(id, ap.custom || []) || PRESETS[0]
}

/** The chosen font; Poppins is there already and needs no rule. */
const fontOf = (name: Ap['font']) => (name && name !== 'poppins' && AP_FONTS[name] ? AP_FONTS[name][1] : '')

/** Full CSS for an appearance: theme colours + font + text size. */
export function appearanceCss(ap: Ap, theme = resolveTheme(ap)): string {
  const font = fontOf(ap.font)
  const size = ap.size && ap.size !== 100 ? ap.size / 100 : 0
  return (
    themeCss(theme) +
    // the built-in themes have these rules in app/theme-text.css
    (theme.id === DEFAULT_DARK || theme.id === DEFAULT_LIGHT
      ? ''
      : textColorCss(theme, 'html[data-theme][data-theme]')) +
    (font
      ? `html{--byk-font-ui:${font};--byk-font-mono:${font}}body,body [style*="Poppins"],body [style*="--byk-font-ui"]{font-family:${font}!important}`
      : '') +
    (size ? `main>*:not(:has(canvas)){zoom:${size}}` : '')
  )
}

function styleEl() {
  let st = document.getElementById('byk-theme-css') as HTMLStyleElement | null
  if (!st) {
    st = document.createElement('style')
    st.id = 'byk-theme-css'
    document.head.appendChild(st)
  }
  return st
}

/** Shows a theme at once (colours only; hard-coded accent colours follow after the page reloads). */
export function previewTheme(ap: Ap, theme: ThemeDef) {
  const html = document.documentElement
  html.setAttribute('data-byk-preview', '') // not a choice yet: the LIGHT / DARK watcher ignores it
  styleEl().textContent = appearanceCss(ap, theme)
  html.setAttribute('data-theme', theme.mode)
}

/** Writes what the page needs before it paints next time (read by the inline script in app/layout.tsx). */
function primeNextPaint(ap: Ap) {
  const th = resolveTheme(ap)
  try {
    const css = appearanceCss(ap, th)
    if (css) localStorage.setItem(AP_CSS_KEY, css)
    else localStorage.removeItem(AP_CSS_KEY)
    localStorage.setItem('byk-theme', th.mode)
  } catch {}
}

/** Makes a saved appearance take effect everywhere on the page. */
export function applyAndReload(ap: Ap) {
  primeNextPaint(ap)
  // chosen in the settings: the card comes back open, the person is still busy in it
  const card = document.querySelector('[data-byk-ap]')
  if (card && !card.closest('[hidden]')) {
    const url = new URL(location.href)
    url.searchParams.set('open', 'appearance')
    history.replaceState(null, '', url)
  }
  location.reload()
}

export function useAppearance() {
  useEffect(() => {
    const html = document.documentElement
    const ap = apGet()
    const theme = resolveTheme(ap)
    let selfTheme = false
    const reloadOnce = () => {
      const last = +(sessionStorage.getItem('byk-ap-rl') || 0)
      if (Date.now() - last < 10000) return false
      sessionStorage.setItem('byk-ap-rl', String(Date.now()))
      location.reload()
      return true
    }
    // 1) Base (dark / light): the side menu's LIGHT / DARK button reads it when it first shows
    if (html.getAttribute('data-theme') !== theme.mode) {
      selfTheme = true
      html.setAttribute('data-theme', theme.mode)
      try {
        localStorage.setItem('byk-theme', theme.mode)
      } catch {}
      if (reloadOnce()) return
      selfTheme = false
    }
    // 2) Colours, font and text size
    styleEl().textContent = appearanceCss(ap, theme)
    primeNextPaint(ap)
    // 3) The account may hold a newer choice (made on another device)
    let gone = false
    apFromAccount(ap).then(remote => {
      if (gone || !remote) return
      apSetLocal(remote)
      primeNextPaint(remote)
      reloadOnce()
    })
    // 4) Follow the device's light / dark setting when asked to
    const mq = matchMedia('(prefers-color-scheme: light)')
    const onMq = () => {
      if (apGet().theme === 'system') applyAndReload(apGet())
    }
    mq.addEventListener('change', onMq)
    // 5) The side menu LIGHT / DARK button: a manual flip picks the built-in dark or light theme
    const tmo = new MutationObserver(() => {
      if (selfTheme || html.hasAttribute('data-byk-preview')) return
      const t = html.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
      const cur = apGet()
      if (resolveTheme(cur).mode === t) return
      const next = { ...cur, theme: t === 'light' ? DEFAULT_LIGHT : DEFAULT_DARK }
      applyAndReload(apSave(next))
    })
    tmo.observe(html, { attributes: true, attributeFilter: ['data-theme'] })
    // 6) Brand colours written as hex / rgb in inline styles -> this theme's accents
    const acc = [theme.a1, theme.a2, theme.a3]
    const pairs: [string, string][] = []
    acc.forEach((h, i) => {
      if (h === OCEAN[i]) return
      const [r, g, b] = hexRgb(h)
      const [R, G, B] = hexRgb(OCEAN[i])
      pairs.push([`(${R}, ${G}, ${B}`, `(${r}, ${g}, ${b}`])
      pairs.push([OCEAN[i], h])
      pairs.push([OCEAN[i].toUpperCase(), h])
    })
    const ATTRS = ['style', 'fill', 'stroke', 'stop-color']
    const fix = (el: Element) => {
      if (el.closest('[data-byk-ap]')) return // theme swatches keep their true colours
      for (const a of ATTRS) {
        const v = el.getAttribute(a)
        if (!v) continue
        let o = v
        for (const [f, t] of pairs) if (o.includes(f)) o = o.split(f).join(t)
        if (o !== v) el.setAttribute(a, o)
      }
    }
    const sweep = (root: Element) => {
      fix(root)
      root.querySelectorAll('[style],[fill],[stroke],[stop-color]').forEach(fix)
    }
    let amo: MutationObserver | null = null
    if (pairs.length) {
      sweep(document.body)
      amo = new MutationObserver(ms => {
        for (const m of ms) {
          if (m.type === 'attributes') fix(m.target as Element)
          else
            m.addedNodes.forEach(n => {
              if (n.nodeType === 1) sweep(n as Element)
            })
        }
      })
      amo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ATTRS })
    }
    return () => {
      gone = true
      mq.removeEventListener('change', onMq)
      tmo.disconnect()
      amo?.disconnect()
    }
  }, [])
}
