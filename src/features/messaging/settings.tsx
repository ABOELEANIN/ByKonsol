'use client'
// The E-MAIL, WHATSAPP and WECOM cards of the Settings page. Each screen is downloaded when its card is opened. As in the side
// menu, a card is not there when the organization has switched its channel off.
import dynamic from 'next/dynamic'
import { useFeatures } from '@/features/company/features'
import { Empty } from '@/shared/ui/kit'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import type { ComponentProps } from 'react'

const loading = () => <Empty>LOADING…</Empty>
const EmailSetup = dynamic(() => import('./components/EmailSetupClient'), { loading })
const WhatsAppSetup = dynamic(() => import('./components/WhatsAppSetupClient'), { loading })
const WecomSetup = dynamic(() => import('./components/WecomSetupClient'), { loading })

export function EmailSettings(props: ComponentProps<typeof EmailSetup>) {
  if (useFeatures().MAIL === false) return null
  return (
    <SettingsCard id="e-mail" icon="email-setup" title="E-MAIL SETTINGS" wide>
      <EmailSetup {...props} />
    </SettingsCard>
  )
}

export function WhatsAppSettings(props: ComponentProps<typeof WhatsAppSetup>) {
  if (useFeatures().MAIL_W === false) return null
  return (
    <SettingsCard id="whatsapp" icon="whatsapp-setup" title="WHATSAPP SETTINGS" wide>
      <WhatsAppSetup {...props} />
    </SettingsCard>
  )
}

/** Portal administrators only */
export function WecomSettings(props: ComponentProps<typeof WecomSetup>) {
  return (
    <SettingsCard id="wecom" icon="wecom-setup" title="WECOM SETTINGS" wide>
      <WecomSetup {...props} />
    </SettingsCard>
  )
}
