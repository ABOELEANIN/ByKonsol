import { SB_URL, SB_KEY } from './name-source'

/*
 * Texts that people typed (names, descriptions, notes) are kept in 12 languages in the database (docs/adr/0013).
 * The screen sends the texts it is about to show and gets them in the language of the viewer.
 */

const LANG_COOKIE = /(?:^|;\s*)byk_lang=([^;]+)/
const PER_CALL = 200
const ASK_AGAIN_MS = 120_000
const WAIT_MS = 250

const shown = new Map<string, string>()
const key = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

/** The language of the screen, from the cookie of the language switch. */
export function screenLanguage(cookies: string): string | null {
  const m = LANG_COOKIE.exec(cookies)
  return m && /^[a-zA-Z-]{2,7}$/.test(m[1]) ? m[1] : null
}

/** A typed text in the viewer's language when the screen already has it, else the text itself: the start value of a form field. */
export function shownText(text: string, arabic?: string): string {
  if (arabic && typeof document !== 'undefined' && screenLanguage(document.cookie) === 'ar') return arabic
  return shown.get(key(text)) ?? text
}

export const shownOf = (text: string) => shown.get(key(text))
const rememberShown = (text: string, v: string) => void shown.set(key(text), v)
export const forgetShown = () => shown.clear()

/** Texts worth asking for: words, not codes, numbers, addresses of pages or e-mail addresses. */
export function isTyped(text: string): boolean {
  if (text.length > 2000 || !/\p{L}/u.test(text)) return false
  if (/^\S+@\S+$|^(https?:|www\.|\/)\S*$/i.test(text)) return false
  if (/^[\x20-\x7e]+$/.test(text) && !/[A-Za-z]{2}/.test(text)) return false
  return !/^(?=.*\d)[A-Z0-9._/-]+$/.test(text)
}

/** Asks the database for these texts in the language of the reader; a refusal is an empty list. */
async function translationsOf(texts: string[], locale: string, key: Record<string, string>) {
  const r = await fetch(SB_URL + '/rest/v1/rpc/fn_shown_texts', {
    method: 'POST',
    body: JSON.stringify({ p_texts: texts, p_lang: locale }),
    headers: { ...key, 'Content-Type': 'application/json' },
  })
  const rows: unknown = r.ok ? await r.json() : null
  return Array.isArray(rows) ? rows : []
}

/** Collects the texts of the screen and asks for them together. `onNew` runs when translations arrived. */
export function shownAsker(locale: string, token: () => Promise<string | null>, onNew: () => void) {
  const asked = new Map<string, number>()
  const waiting = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  async function send() {
    timer = null
    const list = [...waiting].slice(0, PER_CALL)
    list.forEach(t => waiting.delete(t))
    if (waiting.size) timer = setTimeout(send, WAIT_MS)
    const jwt = await token().catch(() => null)
    if (!jwt || !SB_URL || !SB_KEY) return
    try {
      const rows = await translationsOf(list, locale, { apikey: SB_KEY, Authorization: 'Bearer ' + jwt })
      if (stopped || !rows.length) return
      for (const row of rows) rememberShown(row.t, row.v)
      onNew()
    } catch {
      // no connection: the texts stay as they were typed
    }
  }

  return {
    ask(text: string) {
      const last = asked.get(text)
      if (stopped || !isTyped(text) || (last && Date.now() - last < ASK_AGAIN_MS)) return
      asked.set(text, Date.now())
      waiting.add(text)
      timer ??= setTimeout(send, WAIT_MS)
    },
    stop() {
      stopped = true
      if (timer) clearTimeout(timer)
    },
  }
}
