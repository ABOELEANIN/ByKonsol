'use client'
import { useEffect } from 'react'
import { MESSAGES, type Locale } from './messages'
import { SB_URL, SB_KEY } from './name-source'
import { loadBuiltinDict } from './dict'
import { forgetShown, shownAsker, shownOf } from './shown'
import { NAMES_KEY } from '@/infra/cache/privateKeys'

/*
 * Translates every screen's interface text in the browser, from the built-in dictionary of the viewer's language (dict/<lang>.json)
 * plus translations held in the database.
 * English is the base: text with no translation stays English. Data (names, codes, numbers) is left alone
 * because only exact dictionary matches change. Texts people typed come from the database in the viewer's language (shown.ts),
 * also on an English screen. Mark an element translate="no" to keep it untouched.
 */

const LATIN = new Set(['tr', 'fr', 'es', 'de', 'pt', 'ru'])
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT', 'KBD'])
const ATTRS = ['placeholder', 'title', 'aria-label']
const PRE = new RegExp('^[^\\p{L}\\p{N}(\\["“\'‘$]*', 'u')
const SUF = /[\s:：….!?？！؟。*→←↑↓⇅↕]*$/
const NUM = /\d+(?:[.,]\d+)*/g

/** The key of the person who is signed in; null on the public pages, which then get interface words only. */
async function signedInKey(): Promise<string | null> {
  if (!document.cookie.includes('-auth-token')) return null
  const { createClient } = await import('@/infra/supabase/client')
  const { data } = await createClient().auth.getSession()
  return data.session?.access_token ?? null
}

type Dict = Map<string, string>
const key = (s: string) => s.replace(/\s+/g, ' ').trim().toUpperCase()
const split = (s: string) => {
  const pre = (s.match(PRE) || [''])[0]
  const rest = s.slice(pre.length)
  const suf = (rest.match(SUF) || [''])[0]
  return { pre, core: rest.slice(0, rest.length - suf.length), suf }
}

function buildDict(locale: Locale, builtin: Record<string, string>): Dict {
  const m: Dict = new Map()
  const put = (en: string, tr?: string) => {
    if (!tr) return
    const k = key(split(en).core)
    const t = split(tr).core || tr
    if (k && !m.has(k)) m.set(k, t)
  }
  for (const [en, tr] of Object.entries(MESSAGES[locale] || {})) put(en, tr)
  for (const [en, tr] of Object.entries(builtin)) put(en, tr)
  return m
}

function look(m: Dict, core: string, depth = 0): string | undefined {
  const hit = m.get(key(core))
  if (hit !== undefined) return hit
  const nums: string[] = []
  const pat = core.replace(NUM, d => {
    nums.push(d)
    return '{n}'
  })
  if (nums.length) {
    const t = m.get(key(pat))
    if (t !== undefined) {
      let k = 0
      return t.replace(/\{n\}/g, () => nums[k++] ?? '')
    }
  }
  const eg = /^e\.g\.\s+/i.exec(core)
  if (eg && depth < 2) {
    const p = m.get('E.G')
    if (p) return p + ' ' + tr(m, core.slice(eg[0].length), '', depth + 1)
  }
  if (depth < 2)
    for (const sep of [' · ', ' — ', ' – ', ' / ', ' | ']) {
      if (!core.includes(sep)) continue
      const parts = core.split(sep)
      let changed = false
      const out = parts.map(p => {
        const r = tr(m, p, '', depth + 1)
        if (r !== p) changed = true
        return r
      })
      if (changed) return out.join(sep)
    }
  return undefined
}

let LANG = 'en'
function punct(suf: string) {
  if (LANG === 'ar') return suf.replace(/\?/g, '؟')
  if (LANG === 'zh-CN' || LANG === 'ja') return suf.replace(/:/g, '：').replace(/\?/g, '？')
  return suf
}

function tr(m: Dict, s: string, _lang = '', depth = 0): string {
  if (!s || !/[A-Za-z]{2}/.test(s)) return s
  const { pre, core, suf } = split(s)
  if (!core) return s
  let t = look(m, core, depth)
  if (t === undefined) return s
  if (LATIN.has(LANG) && /[A-Z]{2}/.test(core) && core === core.toUpperCase()) t = t.toLocaleUpperCase(LANG)
  return pre + t + punct(suf)
}

/** Interface words first, then texts people typed; `ask` gets every part that has no translation yet. */
function trShown(m: Dict, s: string, ask: (text: string) => void): string {
  if (!s.trim()) return s
  const one = (p: string) => {
    const t = tr(m, p)
    const text = p.trim()
    if (t !== p || !text) return t
    const own = shownOf(text)
    if (own === undefined) {
      if (!m.has(key(split(text).core))) ask(text)
      return p
    }
    const caps = LATIN.has(LANG) && /[A-Z]{2}/.test(text) && text === text.toUpperCase()
    return p.replace(text, () => (caps ? own.toLocaleUpperCase(LANG) : own))
  }
  if (!s.includes(' · ') || m.has(key(split(s).core)) || shownOf(s.trim()) !== undefined) return one(s)
  return s.split(' · ').map(one).join(' · ')
}

function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName.toUpperCase())) return true
    if ((e as HTMLElement).isContentEditable) return true
    if (e.getAttribute('translate') === 'no' || e.classList.contains('notranslate')) return true
  }
  return false
}

export default function AutoTranslate({ locale }: { locale: Locale }) {
  useEffect(() => {
    if (typeof document === 'undefined') return
    let alive = true
    let obs: MutationObserver | null = null
    const texts = new Map<Text, { o: string; t: string }>()
    const attrs = new Map<Element, Record<string, { o: string; t: string }>>()

    let asker: ReturnType<typeof shownAsker> | null = null
    forgetShown()

    const builtinDict = locale === 'en' ? Promise.resolve({}) : loadBuiltinDict(locale)
    builtinDict
      .then(builtin => {
        if (!alive) return
        LANG = locale
        const m = buildDict(locale, builtin)
        const show = (v: string) => trShown(m, v, t => asker?.ask(t))

        const doText = (n: Text) => {
          const v = n.nodeValue || ''
          const rec = texts.get(n)
          if (rec && v === rec.t) return
          if (skipped(n.parentElement)) return
          const t = show(v)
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
          const t = show(v)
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
          if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test((el as HTMLInputElement).type))
            doAttr(el, 'value')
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
                if (
                  mu.attributeName === 'value' &&
                  !(el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test((el as HTMLInputElement).type))
                )
                  continue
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
        // new translations also replace texts already shown
        const refresh = () => {
          if (!alive) return
          // corrections from the database also replace texts already shown from the built-in dictionary
          texts.forEach((r, n) => {
            if (n.isConnected && n.nodeValue === r.t) {
              const t = show(r.o)
              if (t !== r.t) {
                r.t = t
                n.nodeValue = t
              }
            }
          })
          attrs.forEach((rec, el) => {
            for (const [a, v] of Object.entries(rec))
              if (el.getAttribute(a) === v.t) {
                const t = show(v.o)
                if (t !== v.t) {
                  v.t = t
                  el.setAttribute(a, t)
                }
              }
          })
          walk(document.body)
        }
        asker = shownAsker(locale, signedInKey, refresh)

        walk(document.body)
        observe()
        if (locale === 'en') return

        // Names people create (departments, functions, ...) are translated in the database: add them too.
        const col = locale === 'zh-CN' ? 'zh_cn' : locale
        const addNames = (rows: Record<string, string | null>[]) => {
          let added = 0
          for (const r of rows || []) {
            const t = r && r[col]
            if (!r || !r.en || !t) continue
            const k = key(split(r.en).core)
            if (k && m.get(k) !== t) {
              m.set(k, t)
              added++
            }
          }
          if (added) refresh()
        }
        let cachedVersion: number | null = null
        let cachedOwn = false
        try {
          const c = JSON.parse(localStorage.getItem(NAMES_KEY) || 'null')
          if (c && c.col === col && Array.isArray(c.rows)) {
            cachedVersion = typeof c.v === 'number' ? c.v : null
            cachedOwn = c.own === true
            addNames(c.rows)
          }
        } catch {}
        if (SB_URL && SB_KEY) {
          const publicKey = SB_KEY
          ;(async () => {
            const token = await signedInKey().catch(() => null)
            const rpcHeaders = {
              apikey: publicKey,
              Authorization: 'Bearer ' + (token || publicKey),
              'Content-Type': 'application/json',
            }
            // the database says which version of the translations it holds: fetch them again only when that changed
            let v: number | null = null
            try {
              const r = await fetch(SB_URL + '/rest/v1/rpc/fn_name_translations_ver', {
                method: 'POST',
                body: '{}',
                headers: rpcHeaders,
              })
              if (r.ok) {
                const n = Number(await r.json())
                if (Number.isFinite(n)) v = n
              }
            } catch {}
            if (v !== null && v === cachedVersion && cachedOwn === !!token) return
            const page = async (sel: string) => {
              let all: Record<string, string | null>[] = []
              for (let off = 0; off < 50000; off += 1000) {
                const r = await fetch(
                  SB_URL + '/rest/v1/rpc/fn_name_translations_x?' + sel + 'order=en&limit=1000&offset=' + off,
                  { method: 'POST', body: '{}', headers: rpcHeaders },
                )
                if (!r.ok) return null
                const rows = await r.json()
                if (!Array.isArray(rows)) return null
                all = all.concat(rows)
                if (rows.length < 1000) break
              }
              return all
            }
            const rows = (await page('select=en,' + col + '&')) || (await page(''))
            if (!rows) return
            const mine = rows.filter(r => r && r.en && r[col]).map(r => ({ en: r.en, [col]: r[col] }))
            try {
              localStorage.setItem(NAMES_KEY, JSON.stringify({ v, col, own: !!token, rows: mine }))
            } catch {}
            try {
              sessionStorage.removeItem('byk_names3')
            } catch {}
            if (alive) addNames(mine)
          })().catch(() => {})
        }
      })
      .catch(() => {})

    return () => {
      alive = false
      asker?.stop()
      obs?.disconnect()
      texts.forEach((r, n) => {
        if (n.isConnected && n.nodeValue === r.t) n.nodeValue = r.o
      })
      attrs.forEach((r, el) => {
        for (const [a, v] of Object.entries(r)) if (el.getAttribute(a) === v.t) el.setAttribute(a, v.o)
      })
      LANG = 'en'
    }
  }, [locale])
  return null
}
