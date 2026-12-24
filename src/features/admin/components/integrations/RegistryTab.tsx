import type { Integrations } from './useIntegrations'
import { Badge, C, Empty, Td, Th, exo, mono } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { ApiSwitch } from './ApiSwitch'
import { FREE_LABEL, ctl, freeColor } from './shared'
import { pressRow } from '@/shared/ui/press'

/** Every known data source, with its licence and its switch. */
export function RegistryTab({ m }: { m: Integrations }) {
  const { providers, loading, busy, allOn, setEnabled, openProvider } = m
  if (!loading && !providers.length && m.why.list) return <Waiting why={m.why.list} again={m.loadProviders} />
  return (
    <>
      {loading ? (
        <Empty>LOADING…</Empty>
      ) : providers.length === 0 ? (
        <Empty>NO PROVIDERS MATCH</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>PROVIDER</Th>
                <Th>INDUSTRY</Th>
                <Th>CATEGORY</Th>
                <Th>ACCESS</Th>
                <Th>COMMERCIAL USE</Th>
                <Th>AUTH</Th>
                <Th>QUOTA</Th>
                <Th>ON / OFF</Th>
                <Th>STATUS</Th>
              </tr>
            </thead>
            <tbody>
              {providers.map(p => (
                <tr key={p.code} {...pressRow(() => openProvider(p.code))} style={{ cursor: 'pointer' }}>
                  <Td style={{ fontFamily: exo, fontSize: 13 }}>
                    <b>{p.provider_name}</b>
                    <div style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>{p.code}</div>
                  </Td>
                  <Td style={{ fontFamily: mono, fontSize: 12 }}>{p.industry}</Td>
                  <Td style={{ fontFamily: mono, fontSize: 12 }}>{String(p.category).replace(/_/g, ' ')}</Td>
                  <Td>
                    <Badge color={freeColor(p.free_access_status)}>
                      {FREE_LABEL[p.free_access_status] || p.free_access_status}
                    </Badge>
                  </Td>
                  <Td style={{ fontFamily: mono, fontSize: 12 }}>{p.commercial_use_allowed || '—'}</Td>
                  <Td style={{ fontFamily: mono, fontSize: 12 }}>{p.authentication_type || '—'}</Td>
                  <Td style={{ fontFamily: exo, fontSize: 12, color: C.sec, maxWidth: 280 }}>{p.rate_limits || '—'}</Td>
                  <Td>
                    <ApiSwitch
                      on={!!p.enabled}
                      dim={allOn === false}
                      disabled={busy === 'en:' + p.code}
                      onClick={() => setEnabled(p, !p.enabled)}
                    />
                  </Td>
                  <Td>
                    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {p.status !== 'ACTIVE' && <Badge color={C.red}>{p.status}</Badge>}
                      <Badge color={p.verification_status === 'UNVERIFIED' ? C.amber : C.blue}>
                        {String(p.verification_status).replace('_', ' ')}
                      </Badge>
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/** Which data sources the list shows. */
export function RegistryFilters({ m }: { m: Integrations }) {
  const { q, setQ, industry, setIndustry, category, setCategory, free, setFree, categories } = m
  return (
    <>
      <input
        aria-label="Search providers"
        placeholder="Search providers…"
        value={q}
        onChange={e => setQ(e.target.value)}
        style={{ ...ctl, minWidth: 200 }}
      />
      <select aria-label="Industry" value={industry} onChange={e => setIndustry(e.target.value)} style={ctl}>
        <option value="">All industries</option>
        <option value="AVIATION">Aviation</option>
        <option value="MARITIME">Maritime</option>
        <option value="SHARED">Shared</option>
      </select>
      <select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)} style={ctl}>
        <option value="">All categories</option>
        {categories.map(c => (
          <option key={c} value={c}>
            {c.replace(/_/g, ' ')}
          </option>
        ))}
      </select>
      <select aria-label="Free or paid" value={free} onChange={e => setFree(e.target.value)} style={ctl}>
        <option value="">Free and paid</option>
        <option value="FREE">Free</option>
        <option value="PAID">Paid or non-commercial</option>
      </select>
    </>
  )
}
