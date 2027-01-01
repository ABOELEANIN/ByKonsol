// A page of customs or cost for managers, admins and people whose work role opens it. The database checks every call.
import type { ReactNode } from 'react'
import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { areaOf, levelOf } from '@/infra/session/work'

const MANAGERS = ['logistics_manager', 'portal_admin', 'super_admin']
const text = { fontFamily: "'Poppins',sans-serif", color: 'var(--byk-sub)', lineHeight: 1.6 }

export async function WorkPage({ page, children }: { page: string; children: ReactNode }) {
  const me = await getMe()
  if (!me) redirect('/login')
  if (me.isPlatformAdmin || MANAGERS.includes(me.portal_role || '')) return children
  const level = levelOf(me.work, areaOf(page))
  if (!level)
    return (
      <div style={{ ...text, padding: '48px 32px', fontSize: 15, maxWidth: 560 }}>
        This page is for the Logistics Manager, admins and people whose work role opens it.
      </div>
    )
  return (
    <>
      {level < 3 && (
        <div role="note" style={{ ...text, padding: '14px 32px 0', fontSize: 13 }}>
          {level === 1
            ? 'Your work role lets you see this page. Changes are refused.'
            : 'You prepare here. Another person with the right to approve decides about it.'}
        </div>
      )}
      {children}
    </>
  )
}
