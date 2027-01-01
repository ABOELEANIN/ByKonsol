'use client'
// The DEMO ORGANIZATIONS and SUPER ADMIN cards of the Settings page. A screen is downloaded when its card is opened.
import dynamic from 'next/dynamic'
import { Empty } from '@/shared/ui/kit'
import { SettingsCard } from '@/shared/ui/SettingsCard'

const SuperSettings = dynamic(() => import('./components/SuperSettingsClient'), {
  loading: () => <Empty>LOADING…</Empty>,
})

const DemoReset = dynamic(() => import('./components/DemoReset'), {
  loading: () => <Empty>LOADING…</Empty>,
})

/** For the Portal Super Admin and Portal Admins */
export function DemoSettings() {
  return (
    <SettingsCard id="demo" icon="demo-organizations" title="DEMO ORGANIZATIONS">
      <DemoReset />
    </SettingsCard>
  )
}

/** For the Portal Super Admin only */
export function SuperAdminSettings() {
  return (
    <SettingsCard id="super-admin" icon="super-admin-settings" title="SUPER ADMIN SETTINGS">
      <SuperSettings />
    </SettingsCard>
  )
}
