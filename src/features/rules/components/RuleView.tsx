import { PURPOSES, ROUTES } from '@/features/clearance/parts'
import { Btn, C, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRules'
import { DIRECTIONS, mayEnd, ruleForm, SIDES, statusOf, stepsOf, type Rule, type Version } from '../lib/rules'
import { Asks, Result } from './words'

type Props = { r: Rule; m: Loaded }
type Names = Record<string, string>
const names = (list: { code: string; name: string }[]): Names => Object.fromEntries(list.map(x => [x.code, x.name]))

function Scope({ label, codes, words }: { label: string; codes: string[] | null; words?: Names }) {
  if (!codes?.length) return null
  return (
    <div style={{ fontSize: 12, color: C.muted }}>
      <Word>{label}</Word>:{' '}
      {codes.map((c, i) => (
        <span key={c}>
          {i > 0 && ', '}
          {words?.[c] ? <Word>{words[c]}</Word> : <Value>{c}</Value>}
        </span>
      ))}
    </div>
  )
}
const Scopes = ({ v, m }: { v: Version; m: Loaded }) => (
  <div style={{ display: 'grid', gap: 2 }}>
    <Scope label="Direction" codes={v.direction ? [v.direction] : null} words={DIRECTIONS} />
    <Scope label="Our organization is in" codes={v.sides} words={SIDES} />
    <Scope label="Operating regimes" codes={v.regimes} words={names(m.home.regimes)} />
    <Scope label="Types of organization" codes={v.activities} words={names(m.home.activities)} />
    <Scope label="Purposes" codes={v.purposes} words={PURPOSES} />
    <Scope label="Routes" codes={v.routes} words={ROUTES} />
    <Scope label="HS codes" codes={v.hs_codes} />
    <Scope label="Countries of origin" codes={v.origins} />
  </div>
)

const Person = ({ label, day, who }: { label: string; day: string | null; who: string | null }) =>
  day ? (
    <div>
      <Word>{label}</Word>: <Value>{[day, who].filter(Boolean).join(' · ')}</Value>
    </div>
  ) : null

function VersionRow({ v, r, m }: Props & { v: Version }) {
  return (
    <tr>
      <Td style={nowrap}>
        <Value>{v.version}</Value>
      </Td>
      <Td style={{ minWidth: 240, color: C.text }}>
        <Word>{v.name}</Word>
        <Scopes v={v} m={m} />
      </Td>
      <Td style={{ minWidth: 220 }}>
        <Result of={v.result} />
        <Asks v={v} authority={m.home.authorities.find(a => a.code === v.authority)?.name} />
      </Td>
      <Td>
        <Value>{[v.source_code, v.article].filter(Boolean).join(' · ')}</Value>
        {!v.source_ok && <Hint>The legal source is not confirmed yet</Hint>}
        {v.review && <Hint>The law changed. Read this rule again.</Hint>}
      </Td>
      <Td style={nowrap}>
        <Value>{[v.effective_from, v.effective_to].filter(Boolean).join(' / ')}</Value>
      </Td>
      <Td style={{ fontSize: 12 }}>
        <Word>{statusOf(v)}</Word>
        <Person label="Written" day={v.written} who={v.writer} />
        <Person label="Approved" day={v.approved} who={v.approver} />
        {v.retired_why && <Typed>{v.retired_why}</Typed>}
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {stepsOf(v, r.shared, m.home).map(s => (
            <Btn key={s.action} small disabled={m.busy} onClick={() => void m.step(v.id, s.action)}>
              {s.label}
            </Btn>
          ))}
          {mayEnd(v, r.shared, m.home) && (
            <ReasonButton busy={m.busy} label="END" run={note => m.step(v.id, 'RETIRED', note)} />
          )}
        </div>
      </Td>
    </tr>
  )
}

/** One rule with all its versions, the newest first */
export function RuleView({ r, m }: Props) {
  const may = r.shared ? m.home.may_share : m.home.may_write
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Btn small variant="ghost" onClick={() => m.open('')}>
          BACK TO THE LIST
        </Btn>
        {may && (
          <Btn small variant="ghost" onClick={() => m.form.open(ruleForm(r))}>
            CHANGE
          </Btn>
        )}
      </div>
      <Card title={r.no}>
        <Table list="rule-versions" heads={['VERSION', 'RULE', 'ANSWER', 'SOURCE', 'COUNTS FROM', 'STATUS', '']}>
          {r.versions.map(v => (
            <VersionRow key={v.id} {...{ v, r, m }} />
          ))}
        </Table>
      </Card>
    </div>
  )
}
