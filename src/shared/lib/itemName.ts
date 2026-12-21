// An item's name in the viewer's language (from the item's 12-language `names`), else its description.
export function itemDisplayName(
  item: { description?: string | null; names?: Record<string, string> | null } | null | undefined,
): string {
  const fallback = item?.description || ''
  try {
    const m = typeof document !== 'undefined' ? document.cookie.match(/(?:^|; )byk_lang=([^;]+)/) : null
    const lang = m ? decodeURIComponent(m[1]) : 'en'
    return item?.names?.[lang] || fallback
  } catch {
    return fallback
  }
}
