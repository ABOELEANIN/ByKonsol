// Built-in interface translations, one JSON file per language: { "English text": "translation" }.
// Only the viewer's language is downloaded. Languages without a file here (de, hi, pt, ja, ru, ko)
// get their texts from the database (public.name_translations) at run time, like user-entered names.
// Check for gaps with: npm run i18n:check

export const BUILTIN_LANGS = ['ar', 'tr', 'fr', 'es', 'zh-CN'] as const
export type BuiltinLang = (typeof BUILTIN_LANGS)[number]

const LOADERS: Record<BuiltinLang, () => Promise<{ default: Record<string, string> }>> = {
  ar: () => import('./ar.json'),
  tr: () => import('./tr.json'),
  fr: () => import('./fr.json'),
  es: () => import('./es.json'),
  'zh-CN': () => import('./zh-CN.json'),
}

/** The built-in dictionary of one language ({} for a language that has none). */
export async function loadBuiltinDict(locale: string): Promise<Record<string, string>> {
  const load = LOADERS[locale as BuiltinLang]
  return load ? (await load()).default : {}
}

/** All built-in dictionaries, as { English text: [ar, tr, fr, es, zh-CN] } (translation admin screen). */
export async function loadAllBuiltinRows(): Promise<Record<string, (string | undefined)[]>> {
  const dicts = await Promise.all(BUILTIN_LANGS.map(loadBuiltinDict))
  const rows: Record<string, (string | undefined)[]> = {}
  dicts.forEach((d, i) => {
    for (const [en, t] of Object.entries(d)) (rows[en] ||= [])[i] = t
  })
  return rows
}
