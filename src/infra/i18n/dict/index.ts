// Built-in interface translations, one JSON file per language: { "English text": "translation" }.
// Only the viewer's language is downloaded. Names from the database and corrections made on /admin/translations come on top
// (heldNames.ts). Check for gaps with: npm run i18n:check

const BUILTIN_LANGS = ['ar', 'tr', 'fr', 'es', 'zh-CN', 'de', 'hi', 'pt', 'ja', 'ru', 'ko'] as const
type BuiltinLang = (typeof BUILTIN_LANGS)[number]

const LOADERS: Record<BuiltinLang, () => Promise<{ default: Record<string, string> }>> = {
  ar: () => import('./ar.json'),
  tr: () => import('./tr.json'),
  fr: () => import('./fr.json'),
  es: () => import('./es.json'),
  'zh-CN': () => import('./zh-CN.json'),
  de: () => import('./de.json'),
  hi: () => import('./hi.json'),
  pt: () => import('./pt.json'),
  ja: () => import('./ja.json'),
  ru: () => import('./ru.json'),
  ko: () => import('./ko.json'),
}

/** The built-in dictionary of one language ({} for English). */
export async function loadBuiltinDict(locale: string): Promise<Record<string, string>> {
  const load = LOADERS[locale as BuiltinLang]
  return load ? (await load()).default : {}
}

/** All built-in dictionaries, as { English text: [ar, tr, fr, es, zh-CN, de, …] } (translation admin screen). */
export async function loadAllBuiltinRows(): Promise<Record<string, (string | undefined)[]>> {
  const dicts = await Promise.all(BUILTIN_LANGS.map(loadBuiltinDict))
  const rows: Record<string, (string | undefined)[]> = {}
  dicts.forEach((d, i) => {
    for (const [en, t] of Object.entries(d)) (rows[en] ||= [])[i] = t
  })
  return rows
}
