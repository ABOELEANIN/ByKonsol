// Each setting had a page of its own until 24 Dec 2026. Now it is a card on ALL SETTINGS, which opens at that card.
import { notFound, redirect } from 'next/navigation'

const CARD = new Map([
  ['account', 'account'],
  ['appearance', 'appearance'],
  ['my-map', 'my-map'],
  ['mail-documents', 'mail'],
  ['order-entry', 'order-entry'],
  ['compliance', 'customs-modules'],
  ['exchange-rates', 'exchange-rates'],
  ['system', 'system'],
])

type Props = { params: Promise<{ section: string }>; searchParams: Promise<{ company?: string }> }

export default async function SettingPage(props: Props) {
  const open = CARD.get((await props.params).section)
  if (!open) notFound()
  const { company } = await props.searchParams
  redirect(`/settings?${new URLSearchParams({ open, ...(company && { company }) })}`)
}
