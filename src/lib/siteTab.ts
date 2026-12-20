/** The browser-tab title and icon, set by the Portal Super Admin in the website editor (site_content 'landing' → tab). */
export const DEFAULT_TAB_TITLE = 'ByKONSOL'

export async function readSiteTab(): Promise<{ title: string; icon: string; version: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  try {
    const res = await fetch(`${url}/rest/v1/site_content?key=eq.landing&select=tab:content->tab,updated_at`, {
      headers: { apikey: key!, Authorization: `Bearer ${key}` },
      next: { revalidate: 60 },
    })
    const row = res.ok ? ((await res.json()) as any[])[0] : null
    const tab = row?.tab || {}
    return {
      title: typeof tab.title === 'string' && tab.title.trim() ? tab.title.trim() : DEFAULT_TAB_TITLE,
      icon: typeof tab.icon === 'string' ? tab.icon : '',
      version: row?.updated_at ? String(Date.parse(row.updated_at) || '') : '0',
    }
  } catch {
    return { title: DEFAULT_TAB_TITLE, icon: '', version: '0' }
  }
}

/** The ByK mark, drawn so it reads at 16 px without web fonts */
export const BYK_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="50%" stop-color="#6366F1"/><stop offset="100%" stop-color="#A855F7"/></linearGradient></defs><rect width="80" height="80" rx="14" fill="#06080D"/><text x="18" y="64" font-family="Arial Black,Arial,Helvetica,sans-serif" font-weight="900" font-size="72" fill="url(#g)">K</text><text x="4" y="75" font-family="Arial Black,Arial,Helvetica,sans-serif" font-weight="900" font-size="17" fill="#FFFFFF">By</text></svg>`
