import { cookies, headers } from 'next/headers'
import { isLocale, LOCALES, RTL, type Locale } from './messages'

const LANG_COOKIE = 'byk_lang'

/** Language order: the user's saved choice (cookie, set from their profile) → browser → English */
export async function getLocale(): Promise<Locale> {
  try {
    const c = (await cookies()).get(LANG_COOKIE)?.value
    if (isLocale(c)) return c
    const al = (await headers()).get('accept-language') || ''
    for (const part of al.split(',')) {
      const tag = part.split(';')[0].trim()
      if (isLocale(tag)) return tag
      const base = tag.split('-')[0]
      if (base === 'zh') return 'zh-CN'
      const hit = (LOCALES as readonly string[]).find(l => l === base)
      if (hit) return hit as Locale
    }
  } catch {}
  return 'en'
}

export const dirOf = (l: Locale) => (RTL.includes(l) ? 'rtl' : 'ltr')
