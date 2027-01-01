// /document-settings: header, footer, stamp and watermark of the company's generated documents
// Logistics Manager only (owner 16 Dec 2026); a Director or admin gets it while acting as the LM. The database checks every call.
import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { DocSettingsClient } from '@/features/documents/settings'

export const dynamic = 'force-dynamic'

export default async function DocumentSettingsPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  const m = me
  const ok = String(m.portal_role) === 'logistics_manager'
  if (!ok) redirect('/home')
  return <DocSettingsClient />
}
