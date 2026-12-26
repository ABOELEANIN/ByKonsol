import { useState } from 'react'
import { Btn, C, Empty, Select, Td } from '@/shared/ui/kit'
import { Card, nowrap, num, Table, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useCompliance'
import { changes, type FullRun, type Run } from '../lib/evidence'
import { moment, pad, State } from './parts'

const Count = ({ n, bad }: { n: number; bad?: boolean }) => (
  <Td style={{ ...num, color: bad && n ? C.red : undefined }}>
    <Value>{n}</Value>
  </Td>
)
function RunLine({ m, run }: { m: Loaded; run: Run }) {
  const open = run.status === 'QUEUED' || run.status === 'RUNNING'
  return (
    <tr>
      <Count n={run.run_no} />
      <Td style={nowrap}>
        <Value>{moment(run.asked_at)}</Value>
      </Td>
      <Td>
        <Value>{run.asked_name}</Value>
      </Td>
      <Td>
        <Value>{[run.kind, run.what].filter(Boolean).join(' ')}</Value>
      </Td>
      <Td>
        <State>{run.status}</State>
      </Td>
      <Count n={run.tests} />
      <Count n={run.passed} />
      <Count n={run.failed} bad />
      <Count n={run.blocked} bad />
      <Td>{run.review ? <State>{run.review}</State> : '—'}</Td>
      <Td style={nowrap}>
        <Btn small variant="ghost" onClick={() => m.show(run.id)}>
          EVIDENCE
        </Btn>{' '}
        {open && m.home.may.run && (
          <Btn small variant="ghost" color={C.red} disabled={m.busy} onClick={() => m.stop(run.id)}>
            STOP
          </Btn>
        )}
      </Td>
    </tr>
  )
}

/** What is different between two runs */
function Compare({ m }: { m: Loaded }) {
  const [[a, b], setIds] = useState(['', ''])
  const [pair, setPair] = useState<[FullRun, FullRun] | null>(null)
  const options = m.home.runs.map(r => ({ value: r.id, label: `${r.run_no} · ${moment(r.asked_at)}` }))
  const compare = async () => {
    const [before, after] = await Promise.all([m.read(a), m.read(b)])
    setPair(before && after ? [before, after] : null)
  }
  const list = pair ? changes(...pair) : []
  return (
    <Card title="COMPARE TWO RUNS">
      <div style={{ ...pad, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Select
          value={a}
          onChange={v => setIds([v, b])}
          options={options}
          placeholder="Earlier run"
          style={{ width: 220 }}
        />
        <Select
          value={b}
          onChange={v => setIds([a, v])}
          options={options}
          placeholder="Later run"
          style={{ width: 220 }}
        />
        <Btn disabled={!a || !b || a === b} onClick={compare}>
          COMPARE
        </Btn>
      </div>
      {pair && !list.length && <Empty>Every test of both runs gave the same.</Empty>}
      {!!list.length && (
        <Table heads={['TEST', 'NAME', 'BEFORE', 'AFTER', 'FIGURES']}>
          {list.map(c => (
            <tr key={c.id}>
              <Td>
                <Value>{c.id}</Value>
              </Td>
              <Td>{c.title}</Td>
              <Td>
                <State>{c.before}</State>
              </Td>
              <Td>
                <State>{c.after}</State>
              </Td>
              <Td>{c.figures}</Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function RunsTab({ m }: { m: Loaded }) {
  const heads = [
    'RUN',
    'WHEN',
    'ASKED BY',
    'WHAT',
    'STATUS',
    'TESTS',
    'PASSED',
    'FAILED',
    'NOT CARRIED OUT',
    'REVIEW',
    '',
  ]
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Card title="RUNS">
        {m.home.runs.length ? (
          <Table heads={heads} list="compliance-runs">
            {m.home.runs.map(r => (
              <RunLine key={r.id} m={m} run={r} />
            ))}
          </Table>
        ) : (
          <Empty>No run yet.</Empty>
        )}
      </Card>
      {m.home.runs.length > 1 && <Compare m={m} />}
    </div>
  )
}
