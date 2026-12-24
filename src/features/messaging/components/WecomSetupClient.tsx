'use client'
/** WECOM SETUP: a portal administrator connects the one ByKonsol app at WeCom and gives each organization its account. */
import { PageHeader } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { useWecomStatus } from '../hooks/useWecomSetup'
import { AccountsPanel, type Organization } from './wecom/AccountsPanel'
import { KeysPanel } from './wecom/KeysPanel'

export default function WecomSetupClient({ organizations }: { organizations: Organization[] }) {
  const { status, why, reload } = useWecomStatus()
  return (
    <div style={{ padding: '24px 32px', maxWidth: 980 }}>
      <PageHeader
        kicker="WECOM"
        title="WECOM SETTINGS"
        sub="Connect WeCom once, so that people in WeChat can write to every organization."
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {!status && <Waiting why={why} again={reload} />}
        {status?.setup && <KeysPanel status={status} setup={status.setup} onSaved={reload} />}
        {status?.setup && status.ready && <AccountsPanel organizations={organizations} />}
      </div>
    </div>
  )
}
