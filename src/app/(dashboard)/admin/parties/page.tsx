import { redirect } from 'next/navigation'

// Parties are the Stakeholders: one list, kept in Master Data PARTNERS
export default async function PartiesPage(props: { searchParams?: Promise<{ q?: string }> }) {
  const searchParams = await props.searchParams;
  redirect(searchParams?.q ? `/stakeholders?tab=details&q=${encodeURIComponent(searchParams.q)}` : '/stakeholders')
}
