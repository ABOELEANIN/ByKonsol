import { C, Empty, Td } from '@/shared/ui/kit'
import { Card, nowrap, Table, Tick, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useCompliance'
import { moment } from './parts'

/** The rules the tests check: formula, rounding, source, who decides, and what no test covers yet */
export function RulesTab({ m }: { m: Loaded }) {
  const heads = ['RULE', 'NAME', 'FORMULA', 'ROUNDING', 'SOURCE', 'VALID FROM', 'WHO DECIDES', 'MOVEMENTS', 'BUILDS ON']
  return (
    <Card title="RULES">
      <Table heads={[...heads, 'TESTS', 'NOT COVERED HERE']} list="compliance-rules">
        {m.home.rules.map(r => (
          <tr key={r.id}>
            <Td style={{ ...nowrap, color: C.text }}>
              <Value>{r.id}</Value>
            </Td>
            <Td>{r.title}</Td>
            {[r.formula, r.rounding, r.source, r.valid_from, r.decides, r.movements].map((v, i) => (
              <Td key={heads[i + 2]}>
                <Value>{v}</Value>
              </Td>
            ))}
            <Td>
              <Value>{r.depends_on.join(', ') || '—'}</Value>
            </Td>
            <Td>
              <Value>{r.tests.join(', ')}</Value>
            </Td>
            <Td>
              <Value>{r.not_covered || '—'}</Value>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

const WHAT: Record<string, string> = {
  ...{
    RUN_ASKED: 'Run asked for',
    RUN_STOPPED: 'Run stopped',
    REVIEWED: 'Run reviewed',
    DEMO_RESET: 'Demo data reset',
  },
  ...{ EXPORTED: 'Evidence exported', DEFECT_CHANGED: 'Defect changed', RIGHT_GIVEN: 'Right given' },
  ...{ RIGHT_TAKEN: 'Right taken away', TESTS_CHANGED: 'Tests installed', EVIDENCE_BROUGHT: 'Evidence brought here' },
}
/** Who asked, stopped, reviewed, reset or exported */
export function HistoryTab({ m }: { m: Loaded }) {
  if (!m.home.events.length) return <Empty>Nothing happened yet.</Empty>
  return (
    <Card title="HISTORY">
      <Table heads={['WHEN', 'WHO', 'WHAT HAPPENED', 'RUN', 'NOTE']} list="compliance-history">
        {m.home.events.map(e => (
          <tr key={e.id}>
            <Td style={nowrap}>
              <Value>{moment(e.at)}</Value>
            </Td>
            <Td>
              <Value>{e.person}</Value>
            </Td>
            <Td>{WHAT[e.what]}</Td>
            <Td>
              <Value>{e.run_no ?? '—'}</Value>
            </Td>
            <Td>
              <Value>{e.note ?? '—'}</Value>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

const RIGHTS = [
  ['REPORT', 'Read results'],
  ['RUN', 'Run tests'],
  ['REVIEW', 'Review runs of others'],
  ['RESET', 'Reset demo data'],
] as const
/** The Portal Super Admin says which portal admin may do what */
export function RightsTab({ m }: { m: Loaded }) {
  if (!m.home.people.length) return <Empty>There is no portal admin yet.</Empty>
  return (
    <Card title="RIGHTS">
      <Table heads={['PORTAL ADMIN', 'MAY']}>
        {m.home.people.map(p => (
          <tr key={p.id}>
            <Td style={{ color: C.text }}>
              <Value>{p.name ?? '—'}</Value>
            </Td>
            <Td>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                {RIGHTS.map(([what, label]) => (
                  <Tick key={what} on={p.rights.includes(what)} set={on => void m.give(p.id, what, on)}>
                    {label}
                  </Tick>
                ))}
              </div>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
