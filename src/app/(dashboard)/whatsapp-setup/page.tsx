// Now a card on ALL SETTINGS
import { redirect } from 'next/navigation'

export default function WhatsAppSetupPage() {
  redirect('/settings?open=whatsapp')
}
