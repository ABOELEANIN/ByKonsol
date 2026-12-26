'use client'
/** WECOM SETUP: a portal administrator connects the one ByKONSOL app at WeCom and gives each organization its account. */
import { C, exo } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { useWecomStatus } from '../hooks/useWecomSetup'
import { AccountsPanel, type Organization } from './wecom/AccountsPanel'
import { KeysPanel } from './wecom/KeysPanel'

export default function WecomSetupClient({ organizations }: { organizations: Organization[] }) {
  const { status, why, reload } = useWecomStatus()
  return (
    <div style={{ padding: '16px 20px' }}>
      <div style={{ marginBottom: 16, fontFamily: exo, fontSize: 13, color: C.sec }}>
        Connect WeCom once, so that people in WeChat can write to every organization.
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {!status && <Waiting why={why} again={reload} />}
        {status?.setup && <KeysPanel status={status} setup={status.setup} onSaved={reload} />}
        {status?.setup && status.ready && <AccountsPanel organizations={organizations} />}
      </div>
    </div>
  )
}
