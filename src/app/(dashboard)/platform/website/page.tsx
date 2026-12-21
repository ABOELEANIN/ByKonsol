import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import WebsiteEditor from './WebsiteEditor'
import SitePages from './SitePages'
import LoginEditor from './LoginEditor'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function WebsitePage() {
  const me = await getMe()
  if (me?.portal_role !== 'super_admin') {
    return (
      <div
        style={{
          padding: '48px 32px',
          fontFamily: "'Poppins',sans-serif",
          color: 'var(--byk-sub)',
          fontSize: 15,
          maxWidth: 560,
        }}
      >
        Only the Portal Super Admin can edit the website. Ask Ahmed if a change is needed.
      </div>
    )
  }
  const supabase = await createClient()
  const { data } = await supabase
    .from('site_content')
    .select('content, updated_at, updated_by')
    .eq('key', 'landing')
    .maybeSingle()
  let by: string | null = null
  if (data?.updated_by) {
    const { data: u } = await supabase.from('users').select('full_name').eq('id', data.updated_by).maybeSingle()
    by = u?.full_name || null
  }
  return (
    <SitePages
      landing={
        <WebsiteEditor initial={data?.content ?? null} publishedAt={data?.updated_at ?? null} publishedBy={by} />
      }
      login={<LoginEditor />}
    />
  )
}
