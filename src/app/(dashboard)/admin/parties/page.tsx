import { redirect } from '@/infra/http/open'

// Parties are the External Organizations: one list, kept in Master Data PARTNERS
export default async function PartiesPage(props: { searchParams?: Promise<{ q?: string }> }) {
  const searchParams = await props.searchParams
  redirect(
    searchParams?.q
      ? `/external-organizations?tab=details&q=${encodeURIComponent(searchParams.q)}`
      : '/external-organizations',
  )
}
