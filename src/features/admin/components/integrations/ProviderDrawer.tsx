import { Fragment } from 'react'
import type { Integrations } from './useIntegrations'
import { Badge, Btn, C, Drawer, exo, mono } from '@/shared/ui/kit'
import { FREE_LABEL, when } from './shared'
import type { ProviderDetail } from './types'

/** Only a source that is connected can be tested and switched. */
function Foot({ m }: { m: Integrations }) {
  const { open, setOpen, busy, testConn, setEnabled } = m
  const source = open?.connector_key ? open : null
  return (
    <>
      {source && (
        <Btn
          variant="ghost"
          color={C.blue}
          disabled={busy === 'test:' + source.code}
          onClick={() => testConn(source.code)}
        >
          TEST CONNECTION
        </Btn>
      )}
      <span style={{ flex: 1 }} />
      {source && (
        <Btn
          variant="ghost"
          color={source.enabled ? C.red : C.green}
          onClick={() => setEnabled(source, !source.enabled)}
        >
          {source.enabled ? 'SWITCH OFF' : 'SWITCH ON'}
        </Btn>
      )}
      <Btn variant="ghost" color={C.muted} onClick={() => setOpen(null)}>
        CLOSE
      </Btn>
    </>
  )
}

/** One data source: its links, licence, keys, endpoints and jobs. */
export function ProviderDrawer({ m }: { m: Integrations }) {
  const { open, setOpen } = m
  return (
    <Drawer
      open={!!open}
      onClose={() => setOpen(null)}
      kicker={open?.industry}
      title={open?.provider_name || ''}
      width={620}
      footer={<Foot m={m} />}
    >
      {open && <ProviderDetails m={m} open={open} />}
    </Drawer>
  )
}

function Endpoints({ list }: { list: ProviderDetail['endpoints'] }) {
  return (
    <div>
      <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginBottom: 4 }}>ENDPOINTS ({list.length})</div>
      {list.length === 0 ? (
        <span style={{ color: C.faint }}>None recorded yet</span>
      ) : (
        list.map(e => (
          <div key={e.id} style={{ borderTop: `1px solid ${C.border}`, padding: '6px 0' }}>
            <div>
              <b>{e.endpoint_name}</b>{' '}
              <Badge color={e.endpoint_status === 'OK' ? C.green : e.endpoint_status === 'FAILING' ? C.red : C.faint}>
                {e.endpoint_status}
              </Badge>
            </div>
            <code style={{ fontFamily: mono, fontSize: 11, color: C.sec, wordBreak: 'break-all' }}>
              {e.http_method} {e.endpoint_url}
            </code>
            {e.description && <div style={{ fontSize: 12, color: C.sec }}>{e.description}</div>}
          </div>
        ))
      )}
    </div>
  )
}

function ProviderDetails({ m, open }: { m: Integrations; open: ProviderDetail }) {
  const { busy, syncNow } = m
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        fontFamily: exo,
        fontSize: 13,
        color: C.text,
        lineHeight: 1.55,
      }}
    >
      <div style={{ color: C.sec }}>{open.description}</div>
      <ProviderFacts open={open} />
      {(open.credentials || []).length > 0 && (
        <div>
          <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginBottom: 4 }}>
            CREDENTIALS (SET IN VERCEL ENVIRONMENT VARIABLES)
          </div>
          {open.credentials.map(c => (
            <div key={c.name} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <code style={{ fontFamily: mono, fontSize: 12 }}>{c.env}</code>
              <Badge color={c.status === 'CONFIGURED' ? C.green : C.amber}>{c.status}</Badge>
            </div>
          ))}
        </div>
      )}
      <Endpoints list={open.endpoints || []} />
      {(open.jobs || []).length > 0 && (
        <div>
          <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginBottom: 4 }}>SYNC JOBS</div>
          {open.jobs.map(j => (
            <div
              key={j.id}
              style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '4px 0' }}
            >
              <code style={{ fontFamily: mono, fontSize: 12 }}>{j.job_key}</code>
              <span style={{ fontSize: 12, color: C.sec }}>every {j.sync_frequency}</span>
              <Badge color={j.enabled ? C.green : C.faint}>{j.enabled ? 'ON' : 'OFF'}</Badge>
              <Btn variant="ghost" color={C.blue} disabled={!!busy} onClick={() => syncNow(j.job_key)}>
                SYNC NOW
              </Btn>
            </div>
          ))}
        </div>
      )}
      {open.usage_7d && (
        <div style={{ fontFamily: mono, fontSize: 12, color: C.sec }}>
          LAST 7 DAYS: {open.usage_7d.calls} calls · {open.usage_7d.errors} errors · avg {open.usage_7d.avg_ms ?? '—'}{' '}
          ms · quota left {open.usage_7d.quota_remaining ?? 'not reported'}
        </div>
      )}
    </div>
  )
}

function ProviderFacts({ open }: { open: ProviderDetail }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: '6px 12px' }}>
      {(
        [
          ['Documentation', open.official_documentation_url],
          ['Website', open.provider_website],
          ['Sign up', open.registration_url],
          ['OpenAPI', open.openapi_documentation_url],
          ['GitHub', open.github_repository_url],
        ] as [string, string][]
      )
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <Fragment key={k}>
            <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>{k.toUpperCase()}</span>
            <a href={v} target="_blank" rel="noreferrer" style={{ color: C.blue, wordBreak: 'break-all' }}>
              {v}
            </a>
          </Fragment>
        ))}
      {(
        [
          ['Access', FREE_LABEL[open.free_access_status] || open.free_access_status],
          ['Commercial use', open.commercial_use_allowed],
          ['Licence', open.license],
          ['Authentication', open.authentication_type],
          ['Rate limits', open.rate_limits],
          ['Coverage', open.geographic_coverage],
          ['Status', open.status + (open.status_note ? ' · ' + open.status_note : '')],
          ['Verified', `${open.verification_status} · ${when(open.last_verified_at)}`],
          ['How verified', open.verification_note],
        ] as [string, string][]
      )
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <Fragment key={k}>
            <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>{k.toUpperCase()}</span>
            <span>{v}</span>
          </Fragment>
        ))}
    </div>
  )
}
