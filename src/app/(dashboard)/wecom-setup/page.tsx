// Now a card on ALL SETTINGS
import { redirect } from 'next/navigation'

export default function WecomSetupPage() {
  redirect('/settings?open=wecom')
}
