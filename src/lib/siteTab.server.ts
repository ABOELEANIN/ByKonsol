import { visitorRead } from '@/infra/supabase/visitorRead'
import { DEFAULT_TAB_TITLE } from './siteTab'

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
