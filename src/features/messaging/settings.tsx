'use client'
// The groups E-MAIL, WHATSAPP and WECOM of the card COMMUNICATION SETTINGS (docs/adr/0128), which shows each only while its channel
// is on. Each screen is downloaded when its group is opened.
import dynamic from 'next/dynamic'
import { Empty } from '@/shared/ui/kit'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import type { ComponentProps } from 'react'

const loading = () => <Empty>LOADING…</Empty>
const EmailSetup = dynamic(() => import('./components/EmailSetupClient'), { loading })
const WhatsAppSetup = dynamic(() => import('./components/WhatsAppSetupClient'), { loading })
const WecomSetup = dynamic(() => import('./components/WecomSetupClient'), { loading })

export function EmailSettings(props: ComponentProps<typeof EmailSetup>) {
  return (
    <SettingsCard id="e-mail" icon="email-setup" title="E-MAIL SETTINGS" inside>
      <EmailSetup {...props} />
    </SettingsCard>
  )
}

export function WhatsAppSettings(props: ComponentProps<typeof WhatsAppSetup>) {
  return (
    <SettingsCard id="whatsapp" icon="whatsapp-setup" title="WHATSAPP SETTINGS" inside>
      <WhatsAppSetup {...props} />
    </SettingsCard>
  )
}

/** Portal administrators only */
export function WecomSettings(props: ComponentProps<typeof WecomSetup>) {
  return (
    <SettingsCard id="wecom" icon="wecom-setup" title="WECOM SETTINGS" inside>
      <WecomSetup {...props} />
    </SettingsCard>
  )
}
