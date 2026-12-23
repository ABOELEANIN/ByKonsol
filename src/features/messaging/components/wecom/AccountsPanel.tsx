'use client'
import { C, Empty, Panel, Select, Td, Th } from '@/shared/ui/kit'
import { useWecomAccounts } from '../../hooks/useWecomSetup'

export type Organization = { id: string; name: string }

/** Which organization owns the messages to each customer service account */
export function AccountsPanel({ organizations }: { organizations: Organization[] }) {
  const { accounts, err, busy, choose } = useWecomAccounts()
  return (
    <Panel title="ACCOUNTS AND ORGANIZATIONS">
      {err && (
        <div role="alert" style={{ padding: '10px 16px', color: C.red, fontSize: 13 }}>
          {err}
        </div>
      )}
      {!accounts?.length ? (
        !err && <Empty>{accounts ? 'NO ACCOUNT AT WECOM YET' : 'LOADING…'}</Empty>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <Th>ACCOUNT AT WECOM</Th>
              <Th>ORGANIZATION</Th>
              <Th>STATUS</Th>
            </tr>
          </thead>
          <tbody>
            {accounts.map(a => (
              <tr key={a.open_kfid}>
                <Td>
                  <span className="notranslate">{a.name}</span>
                </Td>
                <Td>
                  <Select
                    aria-label={`Organization of ${a.name}`}
                    value={a.organization_id || ''}
                    disabled={!!busy}
                    onChange={v => choose(a.open_kfid, v)}
                    options={[
                      { value: '', label: 'Not in use' },
                      ...organizations.map(o => ({ value: o.id, label: o.name })),
                    ]}
                  />
                </Td>
                <Td>
                  {busy === a.open_kfid ? (
                    'SAVING…'
                  ) : a.sync_error ? (
                    <span style={{ color: C.red }}>{a.sync_error}</span>
                  ) : (
                    <span style={{ color: a.organization_id ? C.green : C.faint }}>
                      {a.organization_id ? 'IN USE' : 'NOT IN USE'}
                    </span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}
