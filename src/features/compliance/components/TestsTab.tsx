import { useState } from 'react'
import { Btn, C, Select, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useCompliance'
import { choices, fits, NO_FILTER, type ListedTest } from '../lib/evidence'
import { Filters, moment, pad, State } from './parts'

const BARRED = {
  LIVE: 'This is the live system. Tests never run here; the page only shows evidence that was brought over.',
  NO_KIT: 'The tests are not installed on this database.',
}
const ORDER = ['VERIFIED FAIL', 'BLOCKED', 'NOT RUN', 'VERIFIED PASS']
const line = (test: ListedTest) =>
  ({ test, status: test.last?.status ?? 'NOT RUN', at: test.last?.at ?? null }) as const

/** RUN ALL, one module, one scenario or what failed; and the reset of the demo data */
function Asking({ m }: { m: Loaded }) {
  const [module, setModule] = useState('')
  const [scenario, setScenario] = useState('')
  const { home, busy, going } = m
  const off = busy || !!going
  const list = (key: 'module' | 'scenario') => choices(home.tests, key).map(v => ({ value: v, label: v }))
  return (
    <div style={{ ...pad, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      {home.may.run && (
        <>
          <Btn disabled={off} onClick={() => m.ask('ALL')}>
            RUN ALL
          </Btn>
          <Btn variant="ghost" disabled={off} onClick={() => m.ask('FAILED')}>
            RUN WHAT FAILED
          </Btn>
          <Select
            value={module}
            onChange={setModule}
            options={list('module')}
            placeholder="Module"
            style={{ width: 130 }}
          />
          <Btn variant="ghost" disabled={off || !module} onClick={() => m.ask('MODULE', module)}>
            RUN MODULE
          </Btn>
          <Select
            {...{ value: scenario, onChange: setScenario, options: list('scenario') }}
            placeholder="Scenario"
            style={{ width: 130 }}
          />
          <Btn variant="ghost" disabled={off || !scenario} onClick={() => m.ask('SCENARIO', scenario)}>
            RUN SCENARIO
          </Btn>
        </>
      )}
      {home.may.reset && <ReasonButton busy={off} run={m.reset} label="RESET DEMO DATA" />}
    </div>
  )
}

/** The list of tests, what failed first */
export function TestsTab({ m }: { m: Loaded }) {
  const [filter, setFilter] = useState(NO_FILTER)
  const { home } = m
  const rows = home.tests
    .map(line)
    .filter(fits(filter))
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status))
  return (
    <Card title="TESTS">
      {home.barred ? (
        <div style={pad}>
          <Hint>{BARRED[home.barred]}</Hint>
        </div>
      ) : (
        <Asking m={m} />
      )}
      <Filters tests={home.tests} value={filter} set={setFilter} day />
      <Table heads={['TEST', 'NAME', 'MODULE', 'RULE', 'LAST RESULT', 'WHEN', '']} list="compliance-tests">
        {rows.map(({ test, status, at }) => (
          <tr key={test.id}>
            <Td style={{ ...nowrap, color: C.text }}>
              <Value>{test.id}</Value>
            </Td>
            <Td>
              <div style={{ color: C.text }}>{test.title}</div>
              <div style={{ color: C.faint, fontSize: 12 }}>{test.purpose}</div>
            </Td>
            <Td>
              <Value>{test.module}</Value>
            </Td>
            <Td style={nowrap}>
              <Value>{test.rule_id}</Value>
            </Td>
            <Td>
              <State>{status}</State>
            </Td>
            <Td style={nowrap}>
              <Value>{moment(at)}</Value>
            </Td>
            <Td style={nowrap}>
              {test.last && (
                <Btn small variant="ghost" onClick={() => m.show(test.last?.run_id ?? '', test.id)}>
                  EVIDENCE
                </Btn>
              )}{' '}
              {!home.barred && home.may.run && (
                <Btn small variant="ghost" disabled={m.busy || !!m.going} onClick={() => m.ask('TEST', test.id)}>
                  RUN
                </Btn>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
