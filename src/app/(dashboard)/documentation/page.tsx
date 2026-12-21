import { getMe } from '@/infra/session/me'
import DocsLibrary from '@/components/portal/DocsLibrary'

export const dynamic = 'force-dynamic'

export default async function DocumentationPage() {
  const me = await getMe()
  if (!me) return null
  return <DocsLibrary />
}
