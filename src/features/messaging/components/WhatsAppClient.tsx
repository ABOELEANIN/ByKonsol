'use client'
/** WhatsApp: the messages of the person or the organization. Phones and the ByKONSOL number are set up in WHATSAPP SETUP. */
import Link from '@/shared/lib/nav'
import { Btn, C, PageHeader, useToast } from '@/shared/ui/kit'
import { useWhatsAppMessages } from '../hooks/useWhatsApp'
import { MessagesPanel } from './whatsapp/MessagesPanel'

export default function WhatsAppClient({
  isPlatformAdmin,
  isManager,
}: {
  isPlatformAdmin: boolean
  isManager: boolean
}) {
  const { flash, node } = useToast()
  const { msgs, openFile } = useWhatsAppMessages({ flash })
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {node}
      <PageHeader title="WhatsApp" sub="Alerts, replies, photos and documents sent over WhatsApp." />
      <div style={{ marginBottom: 14 }}>
        <Link href="/settings?open=whatsapp">
          <Btn small variant="ghost" color={C.blue}>
            OPEN WHATSAPP SETTINGS
          </Btn>
        </Link>
      </div>
      <MessagesPanel
        msgs={msgs}
        whose={
          isPlatformAdmin
            ? 'ALL WHATSAPP MESSAGES'
            : isManager
              ? "MY ORGANIZATION'S WHATSAPP MESSAGES"
              : 'MY WHATSAPP MESSAGES'
        }
        onFile={openFile}
      />
    </div>
  )
}
