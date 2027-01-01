import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { useRules, type Flash, type Loaded } from '../hooks/useRules'
import { currentOf, DIRECTIONS, nextOf, ruleForm, statusOf, type Rule } from '../lib/rules'
import { RuleView } from './RuleView'
import { RuleWindow } from './RuleWindow'
import { Result } from './words'

function Line({ r, m }: { r: Rule; m: Loaded }) {
  const v = currentOf(r)
  return (
    <tr>
      <Td style={nowrap}>
        <Value>{r.no}</Value>
      </Td>
      <Td style={{ color: C.text, minWidth: 220 }}>
        <Word>{v.name}</Word>
        {v.review && <Hint>The law changed. Read this rule again.</Hint>}
      </Td>
      <Td>
        <Word>{r.shared ? 'Every organization' : 'Our organization'}</Word>
      </Td>
      <Td>
        <Word>{v.direction ? DIRECTIONS[v.direction] : 'All'}</Word>
      </Td>
      <Td>
        <Result of={v.result} />
      </Td>
      <Td>
        <Value>{v.source_code}</Value>
        {!v.source_ok && <Hint>The legal source is not confirmed yet</Hint>}
      </Td>
      <Td style={{ color: v.counts ? C.green : C.amber }}>
        <Word>{statusOf(v)}</Word>
        {nextOf(r) && <Hint>A newer version waits for its approval</Hint>}
      </Td>
      <Td>
        <Btn small variant="ghost" onClick={() => m.open(r.id)}>
          OPEN
        </Btn>
      </Td>
    </tr>
  )
}

const List = ({ m }: { m: Loaded }) => (
  <Card
    title="CUSTOMS RULES"
    right={
      m.home.may_write && (
        <Btn small onClick={() => m.form.open(ruleForm())}>
          + NEW RULE
        </Btn>
      )
    }
  >
    <div style={{ padding: '10px 14px' }}>
      <Hint>
        A rule counts only after the Customs Manager, the Logistics Director or the Logistics Manager approved it, and
        after its legal source was confirmed. Until then the answer is: Manual legal review required.
      </Hint>
    </div>
    {m.home.rules.length ? (
      <Table list="customs-rules" heads={['RULE', 'NAME', 'FOR', 'DIRECTION', 'ANSWER', 'SOURCE', 'STATUS', '']}>
        {m.home.rules.map(r => (
          <Line key={r.id} {...{ r, m }} />
        ))}
      </Table>
    ) : (
      <Empty>No rules yet.</Empty>
    )}
  </Card>
)

/** CUSTOMS RULES: every rule kept as data, with its versions, its legal source and its approval */
export function RulesTab({ flash }: { flash: Flash }) {
  const m = useRules(flash)
  const { home } = m
  if (!home) return <Waiting why={m.why} again={m.load} />
  const all = { ...m, home }
  const r = home.rules.find(x => x.id === m.at)
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      {r ? <RuleView r={r} m={all} /> : <List m={all} />}
      {m.form.row && <RuleWindow v={m.form.row} m={all} />}
    </>
  )
}
