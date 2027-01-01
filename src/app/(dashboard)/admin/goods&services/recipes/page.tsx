// /admin/goods&services/recipes: Recipes (BOM) and item types of the company (owner 16 Dec 2026). The database checks every call.
import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { RecipesClient } from '@/features/items/recipes'

export const dynamic = 'force-dynamic'

export default async function RecipesPage(props: { searchParams?: Promise<{ company?: string }> }) {
  const searchParams = await props.searchParams
  const me = await getMe()
  if (!me) redirect('/login')
  return (
    <RecipesClient
      isPlatformAdmin={!!me.isPlatformAdmin}
      initialCompany={me.isPlatformAdmin ? searchParams?.company : undefined}
    />
  )
}
