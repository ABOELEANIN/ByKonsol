'use client'
import Link from '@/shared/lib/nav'
import { Badge, Btn, C, Empty, PageHeader, Td, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { useJobs, type Jobs } from '../hooks/useJobs'
import { at, isOpen, progress, STATES, waiting, type Home, type YearJob } from '../lib/jobs'

const TONE = { WAITING: C.amber, RUNNING: C.blue, DONE: C.green, FAILED: C.red, STOPPED: C.sec }
const small = { color: C.faint, fontSize: 12 }

function State({ j }: { j: YearJob }) {
  const said = progress(j)
  return (
    <>
      <Badge color={TONE[j.status]}>{STATES[j.status]}</Badge>
      {said && <div style={small}>{said}</div>}
      {j.restarts > 0 && (
        <div style={small}>
          <Word>Begun again because a record changed:</Word> <Value>{j.restarts}</Value>
        </div>
      )}
      {j.stale && (
        <div style={{ color: C.red, fontSize: 12 }}>
          <Word>Nothing has happened for more than 10 minutes</Word>
        </div>
      )}
      {j.error && <div style={{ color: C.red, fontSize: 12 }}>{j.error}</div>}
    </>
  )
}

function Report({ j, m, may }: { j: YearJob; m: Jobs; may: boolean }) {
  return (
    <tr>
      <Td>
        {j.status === 'DONE' ? (
          <Link href="/customs/yearly" style={{ color: C.blue }}>
            <Value>{j.year}</Value>
          </Link>
        ) : (
          <Value>{j.year}</Value>
        )}
      </Td>
      <Td>
        <State j={j} />
      </Td>
      <Td>
        <Value>{j.orders}</Value>
      </Td>
      <Td>
        <Value>{j.lines ?? '—'}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{at(j.asked_at)}</Value>
        <div style={small}>
          <Value>{j.by}</Value>
        </div>
      </Td>
      <Td style={nowrap}>
        <Value>{at(j.ended_at)}</Value>
      </Td>
      <Td>
        {may && isOpen(j) && (
          <Btn small variant="ghost" color={C.red} disabled={m.busy} onClick={() => void m.step(j.id, 'STOP')}>
            STOP
          </Btn>
        )}
        {may && ['FAILED', 'STOPPED'].includes(j.status) && (
          <Btn small disabled={m.busy} onClick={() => void m.step(j.id, 'AGAIN')}>
            DO IT AGAIN
          </Btn>
        )}
      </Td>
    </tr>
  )
}

function Others({ home }: { home: Home }) {
  const rows = waiting(home)
  if (!rows.length) return <Empty>Nothing waits and nothing failed.</Empty>
  return (
    <Table list="background-work" heads={['WHAT', 'NAME', 'WHAT WAS SAID', 'TRIES', 'SINCE', '']}>
      {rows.map(w => (
        <tr key={w.key}>
          <Td>
            <Word>{w.what}</Word>
            {w.stale && (
              <div style={{ color: C.red, fontSize: 12 }}>
                <Word>Nothing has happened for more than a day</Word>
              </div>
            )}
          </Td>
          <Td>
            <Value>{w.name}</Value>
          </Td>
          <Td>{w.said ?? '—'}</Td>
          <Td>
            <Value>{w.tries}</Value>
          </Td>
          <Td style={nowrap}>
            <Value>{at(w.since)}</Value>
          </Td>
          <Td>
            <Link href={w.page} style={{ color: C.blue }}>
              OPEN
            </Link>
          </Td>
        </tr>
      ))}
    </Table>
  )
}

/** BACKGROUND WORK: yearly reports of big factories, and everything the app does by itself that waits or failed */
export function JobsClient() {
  const { flash, node } = useToast()
  const m = useJobs(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCUSTOMS"
        title="BACKGROUND WORK"
        sub="What the app does by itself: yearly reports in work, and everything that waits, failed or stands still."
      />
      {!home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Card title="YEARLY REPORTS">
            <div style={{ padding: '10px 14px' }}>
              <Hint>
                The report of a year with more than 500 production orders is made here. You can leave the page; you get
                a message when it is ready.
              </Hint>
            </div>
            {home.reports.length ? (
              <Table heads={['YEAR', 'STATUS', 'PRODUCTION ORDERS', 'LINES', 'ASKED FOR', 'ENDED', '']}>
                {home.reports.map(j => (
                  <Report key={j.id} j={j} m={m} may={home.may.year} />
                ))}
              </Table>
            ) : (
              <Empty>No yearly report was made in the background yet.</Empty>
            )}
          </Card>
          <div style={{ height: 14 }} />
          <Card title="WAITS OR FAILED">
            <Others home={home} />
          </Card>
        </>
      )}
      {node}
    </div>
  )
}
