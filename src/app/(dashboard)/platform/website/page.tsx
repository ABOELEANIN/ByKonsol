import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { LoginEditor, SitePages, WebsiteEditor } from '@/features/platform'
import { landingWithAuthor, userFullName } from '@/features/platform/pages'
import { needed } from '@/shared/lib/answers'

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
  // a failed read must not open an empty editor: publishing from it would replace the website
  const data = needed(await landingWithAuthor(supabase))
  let by: string | null = null
  if (data?.updated_by) {
    const { data: u } = await userFullName(supabase, data.updated_by)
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
