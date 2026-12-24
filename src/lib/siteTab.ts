import { visitorRead } from '@/infra/supabase/visitorRead'

/** The browser-tab title and icon, set by the Portal Super Admin in the website editor (site_content 'landing' → tab). */
export const DEFAULT_TAB_TITLE = 'ByKONSOL'

type Row = { tab: { title?: unknown; icon?: unknown } | null; updated_at: string | null }

export async function readSiteTab(): Promise<{ title: string; icon: string; version: string }> {
  const rows = await visitorRead<Row>('site_content?key=eq.landing&select=tab:content->tab,updated_at', 60)
  const row = rows?.[0]
  const { title, icon } = row?.tab || {}
  return {
    title: (typeof title === 'string' && title.trim()) || DEFAULT_TAB_TITLE,
    icon: typeof icon === 'string' ? icon : '',
    version: row?.updated_at ? String(Date.parse(row.updated_at) || '') : '0',
  }
}

/** The ByK mark, drawn so it reads at 16 px without web fonts */
export const BYK_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="50%" stop-color="#6366F1"/><stop offset="100%" stop-color="#A855F7"/></linearGradient></defs><rect width="80" height="80" rx="14" fill="#06080D"/><text x="18" y="64" font-family="Arial Black,Arial,Helvetica,sans-serif" font-weight="900" font-size="72" fill="url(#g)">K</text><text x="4" y="75" font-family="Arial Black,Arial,Helvetica,sans-serif" font-weight="900" font-size="17" fill="#FFFFFF">By</text></svg>`
