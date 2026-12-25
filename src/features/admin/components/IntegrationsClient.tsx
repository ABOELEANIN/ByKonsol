'use client'
import { Btn, C, PageHeader, Panel, exo, mono } from '@/shared/ui/kit'
import { ApiSwitch } from './integrations/ApiSwitch'
import { ConnectionsTab } from './integrations/ConnectionsTab'
import { DataTab } from './integrations/DataTab'
import { MonitoringTab } from './integrations/MonitoringTab'
import { ProviderDrawer } from './integrations/ProviderDrawer'
import { RegistryFilters, RegistryTab } from './integrations/RegistryTab'
import type { Tab } from './integrations/types'
import { useIntegrations } from './integrations/useIntegrations'

/** The one switch over every provider. */
function AllApis({ m }: { m: ReturnType<typeof useIntegrations> }) {
  const { allOn, setAll, busy } = m
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        flexWrap: 'wrap',
        padding: '12px 16px',
        marginBottom: 16,
        borderRadius: 8,
        border: `1px solid ${allOn === false ? C.red : C.border}`,
        background: C.bg,
      }}
    >
      <span style={{ fontFamily: mono, fontSize: 13, fontWeight: 700, letterSpacing: '0.04em', color: C.text }}>
        ALL APIS
      </span>
      <ApiSwitch big on={!!allOn} disabled={allOn === null || busy === 'all'} onClick={() => setAll(!allOn)} />
      <span style={{ fontFamily: exo, fontSize: 13, color: allOn === false ? C.red : C.sec }}>
        {allOn === false
          ? 'All APIs are switched off. No provider is called, even if its own switch is on.'
          : 'Each API also has its own on/off switch in the list below.'}
      </span>
    </div>
  )
}

export default function IntegrationsClient() {
  const m = useIntegrations()
  const { tab, setTab, busy, kind, checkCreds, exportUrl, node } = m
  const tabBtn = (k: Tab) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      style={{
        background: 'none',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? C.blue : 'transparent'}`,
        padding: '6px 10px',
        color: tab === k ? C.text : C.muted,
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
      }}
    >
      {k}
    </button>
  )
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="ADMIN"
        title="API & INTEGRATION SETTINGS"
        sub="AVIATION AND MARITIME DATA PROVIDERS, CONNECTIONS, SYNC AND DATA"
        right={
          <span style={{ display: 'flex', gap: 8 }}>
            <Btn
              variant="ghost"
              color={C.muted}
              onClick={() => window.open(exportUrl(tab === 'DATA' ? kind : 'providers', 'csv'))}
            >
              EXPORT CSV
            </Btn>
            <Btn
              variant="ghost"
              color={C.muted}
              onClick={() => window.open(exportUrl(tab === 'DATA' ? kind : 'providers', 'json'))}
            >
              EXPORT JSON
            </Btn>
          </span>
        }
      />

      <AllApis m={m} />

      <Panel>
        <div
          style={{
            padding: 12,
            borderBottom: `1px solid ${C.border}`,
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <span className="byk-tabs-in">
            {(['REGISTRY', 'CONNECTIONS', 'DATA', 'MONITORING'] as Tab[]).map(tabBtn)}
          </span>
          <span style={{ flex: 1 }} />
          {tab === 'REGISTRY' && <RegistryFilters m={m} />}
          {tab === 'CONNECTIONS' && (
            <Btn variant="ghost" color={C.muted} disabled={busy === 'creds'} onClick={checkCreds}>
              CHECK CREDENTIALS
            </Btn>
          )}
        </div>

        {tab === 'REGISTRY' && <RegistryTab m={m} />}
        {tab === 'CONNECTIONS' && <ConnectionsTab m={m} />}
        {tab === 'DATA' && <DataTab m={m} />}
        {tab === 'MONITORING' && <MonitoringTab m={m} />}
      </Panel>

      <ProviderDrawer m={m} />
      {node}
    </div>
  )
}
