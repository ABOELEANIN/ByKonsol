// Now a card on ALL SETTINGS. The sign-in at Google and Microsoft comes back here with its answer, which goes along.
import { redirect } from 'next/navigation'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function EmailSetupPage(props: Props) {
  const query = new URLSearchParams({ open: 'e-mail' })
  for (const [key, value] of Object.entries(await props.searchParams))
    if (typeof value === 'string' && key !== 'open') query.set(key, value)
  redirect(`/settings?${query}`)
}
