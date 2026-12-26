'use client'
/**
 * WHATSAPP SETUP: the Portal Super Admin connects the one ByKONSOL number for all organizations; every user links the own phone
 * and chooses which alerts arrive there.
 */
import { C, Panel, exo, useToast } from '@/shared/ui/kit'
import { useWaStatus, useWhatsApp } from '../hooks/useWhatsApp'
import { HowItWorks } from './whatsapp/InfoPanels'
import { LinkPanel } from './whatsapp/LinkPanel'
import { NumberSetup } from './whatsapp/NumberSetup'

export default function WhatsAppSetupClient({ myId }: { myId: string }) {
  const { flash, node } = useToast()
  const { status, reload } = useWaStatus()
  const m = useWhatsApp({ myId, status, flash })
  return (
    <div style={{ padding: '16px 20px' }}>
      {node}
      <div style={{ marginBottom: 16, fontFamily: exo, fontSize: 13, color: C.sec }}>
        Link your WhatsApp to get alerts, mark steps done and send photos or documents to a shipment from your phone.
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {status?.setup && (
          <NumberSetup ready={status.ready} number={status.number} setup={status.setup} onSaved={reload} />
        )}
        {status && !status.ready && !status.setup && (
          <Panel>
            <div style={{ padding: '12px 16px', fontFamily: exo, fontSize: 14, color: C.amber, lineHeight: 1.6 }}>
              WhatsApp is not switched on for the portal yet. Linking opens once the Portal Super Admin connects the
              ByKONSOL WhatsApp number.
            </div>
          </Panel>
        )}
        <LinkPanel m={m} />
        <HowItWorks />
      </div>
    </div>
  )
}
