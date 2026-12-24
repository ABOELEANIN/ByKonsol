// Now a card on ALL SETTINGS
import { redirect } from 'next/navigation'

export default function SuperSettingsPage() {
  redirect('/settings?open=super-admin')
}
