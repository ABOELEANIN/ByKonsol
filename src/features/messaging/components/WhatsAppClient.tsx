'use client'
/**
 * WhatsApp: link a person's WhatsApp to their portal login (one ByKonsol number for all companies),
 * choose which alerts arrive there, and see the WhatsApp messages of the company.
 */
import { C, PageHeader, Panel, exo, useToast } from '@/shared/ui/kit'
import { useWhatsApp } from '../hooks/useWhatsApp'
import { HowItWorks, NumberSetup } from './whatsapp/InfoPanels'
import { LinkPanel } from './whatsapp/LinkPanel'
import { MessagesPanel } from './whatsapp/MessagesPanel'

export default function WhatsAppClient({
  myId,
  isPlatformAdmin,
  isManager,
}: {
  myId: string
  isPlatformAdmin: boolean
  isManager: boolean
}) {
  const { flash, node } = useToast()
  const m = useWhatsApp({ myId, flash })
  const { status } = m

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {node}
      <PageHeader
        title="WhatsApp"
        sub="Link your WhatsApp to get alerts, mark steps done and send photos or documents to a shipment from your phone."
      />

      {status && !status.ready && (
        <Panel style={{ marginBottom: 14 }}>
          <div style={{ padding: '12px 16px', fontFamily: exo, fontSize: 14, color: C.amber, lineHeight: 1.6 }}>
            WhatsApp is not switched on for the portal yet. Linking opens once the Portal Super Admin connects the
            ByKonsol WhatsApp number.
          </div>
        </Panel>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
          gap: 14,
          alignItems: 'start',
        }}
      >
        <LinkPanel m={m} />
        <HowItWorks />
      </div>

      {isPlatformAdmin && status?.setup && (
        <div style={{ marginTop: 14 }}>
          <NumberSetup status={status} setup={status.setup} />
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        <MessagesPanel
          msgs={m.msgs}
          whose={isPlatformAdmin ? 'ALL ' : isManager ? "MY ORGANIZATION'S " : 'MY '}
          onFile={m.openFile}
        />
      </div>
    </div>
  )
}
