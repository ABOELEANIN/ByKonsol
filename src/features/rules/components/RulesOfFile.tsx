import { Btn, C, Td } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { useAnswer } from '../hooks/useAnswer'
import type { Flash } from '../hooks/useRules'
import { MISSING, type Answer, type Used } from '../lib/rules'
import { Asks, Result } from './words'

const WHY_NOT = {
  RULE: 'Nobody approved this rule yet',
  SOURCE: 'The legal source of this rule is not confirmed yet',
}
const Row = ({ r }: { r: Used }) => (
  <tr>
    <Td style={nowrap}>
      <Value>{`${r.no} / ${r.version}`}</Value>
    </Td>
    <Td style={{ color: C.text, minWidth: 220 }}>
      <Word>{r.name}</Word>
      {r.why_not && <Hint>{WHY_NOT[r.why_not]}</Hint>}
    </Td>
    <Td>
      <Result of={r.now} />
    </Td>
    <Td style={{ minWidth: 240 }}>
      <Asks v={r} />
    </Td>
    <Td>
      <Value>{[r.source, r.article].filter(Boolean).join(' · ')}</Value>
    </Td>
  </tr>
)

const Before = ({ list }: { list: Answer['before'] }) => (
  <Table list="rule-answers" heads={['DAY', 'ANSWER', 'RULES', 'BY']}>
    {list.map(b => (
      <tr key={b.id}>
        <Td style={nowrap}>
          <Value>{b.on}</Value>
        </Td>
        <Td>
          <Result of={b.result} />
        </Td>
        <Td>
          <Value>{b.rules.join(', ')}</Value>
        </Td>
        <Td>
          <Value>{b.by}</Value>
        </Td>
      </tr>
    ))}
  </Table>
)

type Props = { file: string; at: object; may: boolean; flash: Flash }
/** WHAT THE RULES SAY: the answer for this file today, with the rules, what is missing, and the answers that were kept */
export function RulesOfFile({ file, at, may, flash }: Props) {
  const { answer: a, why, load, busy, keep } = useAnswer(file, at, flash)
  return (
    <Card
      title="3. WHAT THE RULES SAY"
      right={
        may && (
          <Btn small variant="ghost" disabled={busy || !a} onClick={() => void keep()}>
            KEEP THIS ANSWER
          </Btn>
        )
      }
    >
      <NoAnswer why={why} again={load} />
      {a && (
        <>
          <div style={{ padding: '12px 14px', display: 'grid', gap: 6 }}>
            <div>
              <Result of={a.result} />
            </div>
            {a.missing.length > 0 && (
              <div style={{ fontSize: 13, color: C.muted }}>
                <Word>Still missing</Word>:
                {a.missing.map(m => (
                  <div key={m}>
                    <Word>{MISSING[m] ?? m}</Word>
                  </div>
                ))}
              </div>
            )}
            {!a.rules.length && <Hint>No rule covers this file yet. A person has to check it.</Hint>}
          </div>
          {a.rules.length > 0 && (
            <Table list="rules-of-file" heads={['RULE', 'NAME', 'ANSWER', 'WHAT IT ASKS FOR', 'SOURCE']}>
              {a.rules.map(r => (
                <Row key={r.version_id} r={r} />
              ))}
            </Table>
          )}
          {a.before.length > 0 && <Before list={a.before} />}
        </>
      )}
    </Card>
  )
}
