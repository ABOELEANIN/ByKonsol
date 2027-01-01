import { Badge, C, Td } from '@/shared/ui/kit'
import { Typed, Value, Word } from '@/shared/ui/register'
import { stateName, type Source, type State, type Verdict, say } from '../lib/files'
import { VERDICTS } from '../lib/words'

const STATE_COLOR: Record<State, string> = {
  ...{ QUESTION: C.amber, REVIEW: C.red, PREPARE: C.amber, READY: C.blue, SUBMITTED: C.blue },
  ...{ REGISTERED: C.blue, RELEASED: C.green, LEFT: C.green, CLOSED: C.faint },
}
export const StateBadge = ({ of }: { of: State }) => <Badge color={STATE_COLOR[of]}>{stateName(of)}</Badge>
const VERDICT_COLOR: Record<Verdict, string> = {
  ...{ ALLOWED: C.green, CONDITIONAL: C.amber, PENDING: C.red, OUT: C.faint, PROHIBITED: C.red },
}
export const VerdictBadge = ({ of }: { of: Verdict }) => <Badge color={VERDICT_COLOR[of]}>{say(VERDICTS, of)}</Badge>

export const Plain = ({ children }: { children: string | number | null | undefined }) => (
  <Td>
    <Value>{children ?? '—'}</Value>
  </Td>
)
/** The texts a rule stands on. Until a reviewer has approved one, it says so. */
export const Sources = ({ list }: { list: Source[] }) => (
  <div style={{ display: 'grid', gap: 4, fontSize: 12, color: C.muted }}>
    {list.map(s => (
      <div key={s.code}>
        {s.url ? (
          <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ color: C.blue }} title={s.says}>
            <Typed>{s.regulation}</Typed>
          </a>
        ) : (
          <Typed>{s.regulation}</Typed>
        )}{' '}
        {s.article && <Value>({s.article})</Value>}{' '}
        <span style={{ color: C.faint }}>
          <Word>{s.status === 'APPROVED' ? 'Approved by a reviewer' : 'Not approved by a reviewer yet'}</Word>
        </span>
      </div>
    ))}
  </div>
)
