import type { Integrations } from './useIntegrations'
import { Badge, Btn, C, Td, Th, exo, mono } from '@/shared/ui/kit'
import { ApiSwitch } from './ApiSwitch'
import { healthColor, when } from './shared'

/** The data sources that ByKONSOL can call, with their health. */
export function ConnectionsTab({ m }: { m: Integrations }) {
  const { providers, busy, allOn, testConn, setEnabled } = m
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>PROVIDER</Th>
            <Th>CONNECTOR</Th>
            <Th>ON / OFF</Th>
            <Th>HEALTH</Th>
            <Th>LAST SUCCESS</Th>
            <Th>LAST ERROR</Th>
            <Th>KEYS</Th>
            <Th></Th>
          </tr>
        </thead>
        <tbody>
          {providers
            .filter(p => p.connector_key)
            .map(p => (
              <tr key={p.code}>
                <Td style={{ fontFamily: exo, fontSize: 13 }}>
                  <b>{p.provider_name}</b>
                </Td>
                <Td style={{ fontFamily: mono, fontSize: 12 }}>{p.connector_key}</Td>
                <Td>
                  <ApiSwitch
                    on={!!p.enabled}
                    dim={allOn === false}
                    disabled={busy === 'en:' + p.code}
                    onClick={() => setEnabled(p, !p.enabled)}
                  />
                </Td>
                <Td>
                  <Badge color={healthColor(p.health)}>{p.health}</Badge>
                </Td>
                <Td style={{ fontFamily: mono, fontSize: 12 }}>{when(p.last_success_at)}</Td>
                <Td style={{ fontFamily: exo, fontSize: 12, color: C.red, maxWidth: 320 }}>
                  {p.last_error_at ? `${when(p.last_error_at)}` : '—'}
                </Td>
                <Td style={{ fontFamily: mono, fontSize: 12 }}>
                  {Number(p.credentials_missing) > 0 ? (
                    <span style={{ color: C.amber }}>{p.credentials_missing} MISSING</span>
                  ) : (
                    'OK'
                  )}
                </Td>
                <Td>
                  <Btn
                    variant="ghost"
                    color={C.blue}
                    disabled={busy === 'test:' + p.code}
                    onClick={() => testConn(p.code)}
                  >
                    {busy === 'test:' + p.code ? 'TESTING…' : 'TEST'}
                  </Btn>
                </Td>
              </tr>
            ))}
        </tbody>
      </table>
      <div style={{ padding: 12, fontFamily: exo, fontSize: 12, color: C.sec, lineHeight: 1.6 }}>
        Keys are set as environment variables in the Vercel project (never typed here). After adding one, redeploy, then
        press CHECK CREDENTIALS. Providers whose free tier is non-commercial stay off unless you confirm their licence
        covers MyLogistics.
      </div>
    </div>
  )
}
