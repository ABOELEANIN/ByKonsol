'use client'
// The SUPER ADMIN card of the Settings page. The screen is downloaded when the card is opened.
import dynamic from 'next/dynamic'
import { Empty } from '@/shared/ui/kit'
import { SettingsCard } from '@/shared/ui/SettingsCard'

const SuperSettings = dynamic(() => import('./components/SuperSettingsClient'), {
  loading: () => <Empty>LOADING…</Empty>,
})

/** For the Portal Super Admin only */
export function SuperAdminSettings() {
  return (
    <SettingsCard id="super-admin" icon="super-admin-settings" title="SUPER ADMIN SETTINGS">
      <SuperSettings />
    </SettingsCard>
  )
}
