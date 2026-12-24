import type { Integrations } from './useIntegrations'
import { Badge, Btn, C, Td, Th, exo, mono } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { ApiSwitch } from './ApiSwitch'
import { mb, when } from './shared'
import type { Monitor } from './types'

/** Sizes, sync jobs and calls of the last 24 hours. */
export function MonitoringTab({ m }: { m: Integrations }) {
  const { monitor } = m
  if (!monitor) return <Waiting why={m.why.monitor} again={m.loadMonitor} />
  return (
    <>
      <Sizes monitor={monitor} />
      <Jobs m={m} monitor={monitor} />
      <Calls monitor={monitor} />
    </>
  )
}

function Sizes({ monitor }: { monitor: Monitor }) {
  return (
    <div
      style={{
        padding: 12,
        display: 'flex',
        gap: 24,
        flexWrap: 'wrap',
        borderBottom: `1px solid ${C.border}`,
        fontFamily: mono,
        fontSize: 12,
        color: C.sec,
      }}
    >
      <span>
        INTEL DATA <b style={{ color: C.text }}>{mb(monitor.schema_bytes)}</b>
      </span>
      <span>
        WHOLE DATABASE{' '}
        <b style={{ color: monitor.database_bytes > 450 * 1048576 ? C.red : C.text }}>{mb(monitor.database_bytes)}</b>{' '}
        OF 500 MB
      </span>
      {Object.entries(monitor.rows || {}).map(([k, v]) => (
        <span key={k}>
          {k.toUpperCase().replace('_', ' ')} <b style={{ color: C.text }}>{String(v)}</b>
        </span>
      ))}
    </div>
  )
}

function Jobs({ m, monitor }: { m: Integrations; monitor: Monitor }) {
  const { busy, allOn, jobSet, syncNow } = m
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>SYNC JOB</Th>
            <Th>ON / OFF</Th>
            <Th>STATUS</Th>
            <Th>LAST RUN</Th>
            <Th>NEXT RUN</Th>
            <Th>FETCHED / NEW / UPDATED</Th>
            <Th>ERROR</Th>
            <Th></Th>
          </tr>
        </thead>
        <tbody>
          {(monitor.jobs || []).map(j => (
            <tr key={j.job_key}>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>{j.job_key}</Td>
              <Td>
                <ApiSwitch
                  on={!!j.enabled}
                  dim={allOn === false}
                  disabled={busy === 'job:' + j.job_key}
                  onClick={() => jobSet(j.job_key, { enabled: !j.enabled })}
                />
              </Td>
              <Td>
                <Badge
                  color={
                    j.status === 'OK'
                      ? C.green
                      : j.status === 'FAILED'
                        ? C.red
                        : j.status === 'RUNNING'
                          ? C.blue
                          : C.faint
                  }
                >
                  {j.status}
                  {j.attempts ? ` ×${j.attempts}` : ''}
                </Badge>
              </Td>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>{when(j.last)}</Td>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>{when(j.next)}</Td>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>
                {j.fetched} / {j.inserted} / {j.updated}
              </Td>
              <Td style={{ fontFamily: exo, fontSize: 12, color: C.red, maxWidth: 320 }}>{j.error || ''}</Td>
              <Td>
                <Btn
                  variant="ghost"
                  color={C.blue}
                  disabled={busy === 'sync:' + j.job_key}
                  onClick={() => syncNow(j.job_key)}
                >
                  {busy === 'sync:' + j.job_key ? 'RUNNING…' : 'SYNC NOW'}
                </Btn>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Calls({ monitor }: { monitor: Monitor }) {
  return (
    <div style={{ overflowX: 'auto', borderTop: `1px solid ${C.border}` }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>PROVIDER (24 H)</Th>
            <Th>CALLS</Th>
            <Th>ERRORS</Th>
            <Th>AVG MS</Th>
            <Th>QUOTA USED</Th>
          </tr>
        </thead>
        <tbody>
          {(monitor.calls_24h || []).length === 0 ? (
            <tr>
              <td colSpan={5} style={{ padding: '10px 12px', fontFamily: exo, fontSize: 12, color: C.faint }}>
                No calls in the last 24 hours
              </td>
            </tr>
          ) : (
            (monitor.calls_24h || []).map(c => (
              <tr key={c.code}>
                <Td style={{ fontFamily: mono, fontSize: 12 }}>{c.code}</Td>
                <Td>{c.calls}</Td>
                <Td style={{ color: c.errors ? C.red : undefined }}>{c.errors}</Td>
                <Td>{c.avg_ms}</Td>
                <Td>{c.consumed}</Td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}
