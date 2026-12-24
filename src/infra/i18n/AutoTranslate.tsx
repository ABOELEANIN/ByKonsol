'use client'
import { useEffect } from 'react'
import type { Locale } from './messages'
import { SB_URL, SB_KEY } from './name-source'
import { loadBuiltinDict } from './dict'
import { addTranslation, buildDict, setLanguage, translateShown } from './lookup'
import { forgetShown, shownAsker } from './shown'
import { NAMES_KEY } from '@/infra/cache/privateKeys'

/*
 * Translates every screen's interface text in the browser, from the built-in dictionary of the viewer's language (dict/<lang>.json)
 * plus translations held in the database.
 * English is the base: text with no translation stays English. Data (names, codes, numbers) is left alone
 * because only exact dictionary matches change. Texts people typed come from the database in the viewer's language (shown.ts),
 * also on an English screen. Mark an element translate="no" to keep it untouched.
 */

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT', 'KBD'])
const ATTRS = ['placeholder', 'title', 'aria-label']

/** The key of the person who is signed in; null on the public pages, which then get interface words only. */
async function signedInKey(): Promise<string | null> {
  if (!document.cookie.includes('-auth-token')) return null
  const { createClient } = await import('@/infra/supabase/client')
  const { data } = await createClient().auth.getSession()
  return data.session?.access_token ?? null
}

function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName.toUpperCase())) return true
    if ((e as HTMLElement).isContentEditable) return true
    if (e.getAttribute('translate') === 'no' || e.classList.contains('notranslate')) return true
  }
  return false
}

/** The browser's own yes/no window stands outside the page: its question is translated on the way in. Returns the undo. */
function translateQuestions(show: (text: string) => string) {
  const native = window.confirm
  window.confirm = question => native.call(window, (question ?? '').split('\n').map(show).join('\n'))
  return () => void (window.confirm = native)
}

async function versionHeld(headers: Record<string, string>): Promise<number | null> {
  try {
    const r = await fetch(SB_URL + '/rest/v1/rpc/fn_name_translations_ver', { method: 'POST', body: '{}', headers })
    const n = r.ok ? Number(await r.json()) : NaN
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

type Names = Record<string, string | null>[]
/** The names this browser holds in the language of the column */
function cachedNames(col: string): { version: number | null; own: boolean; rows: Names } | null {
  try {
    const c = JSON.parse(localStorage.getItem(NAMES_KEY) || 'null')
    if (c?.col !== col || !Array.isArray(c.rows)) return null
    return { version: typeof c.v === 'number' ? c.v : null, own: c.own === true, rows: c.rows }
  } catch {
    return null
  }
}

/** Keeps the names in this browser, in place of the older kind of copy. */
function keepNames(names: object) {
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify(names))
  } catch {}
  try {
    sessionStorage.removeItem('byk_names3')
  } catch {}
}

export default function AutoTranslate({ locale }: { locale: Locale }) {
  useEffect(() => {
    if (typeof document === 'undefined') return
    let alive = true
    let obs: MutationObserver | null = null
    let untranslateQuestions = () => {}
    const texts = new Map<Text, { o: string; t: string }>()
    const attrs = new Map<Element, Record<string, { o: string; t: string }>>()

    let asker: ReturnType<typeof shownAsker> | null = null
    forgetShown()

    const builtinDict = locale === 'en' ? Promise.resolve({}) : loadBuiltinDict(locale)
    builtinDict
      .then(builtin => {
        if (!alive) return
        setLanguage(locale)
        const m = buildDict(locale, builtin)
        const show = (v: string) => translateShown(m, v, t => asker?.ask(t))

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
        untranslateQuestions = translateQuestions(show)
        if (locale === 'en') return

        // Names people create (departments, functions, ...) are translated in the database: add them too.
        const col = locale === 'zh-CN' ? 'zh_cn' : locale
        const addNames = (rows: Record<string, string | null>[]) => {
          let added = 0
          for (const r of rows || []) {
            const t = r && r[col]
            if (!r || !r.en || !t) continue
            if (addTranslation(m, r.en, t, true)) added++
          }
          if (added) refresh()
        }
        const cached = cachedNames(col)
        if (cached) addNames(cached.rows)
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
            const v = await versionHeld(rpcHeaders)
            if (v !== null && cached?.version === v && cached.own === !!token) return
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
            keepNames({ v, col, own: !!token, rows: mine })
            if (alive) addNames(mine)
          })().catch(() => {})
        }
      })
      .catch(() => {})

    return () => {
      alive = false
      asker?.stop()
      obs?.disconnect()
      untranslateQuestions()
      texts.forEach((r, n) => {
        if (n.isConnected && n.nodeValue === r.t) n.nodeValue = r.o
      })
      attrs.forEach((r, el) => {
        for (const [a, v] of Object.entries(r)) if (el.getAttribute(a) === v.t) el.setAttribute(a, v.o)
      })
      setLanguage('en')
    }
  }, [locale])
  return null
}
