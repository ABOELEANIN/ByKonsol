import Link from '@/shared/lib/nav'
import { ROUTES } from '@/features/clearance/parts'
import { SCENARIOS, wordOf } from '@/features/customs/names'
import { labelIn } from '@/features/industrial/parts'
import { Badge, Btn, C, Td } from '@/shared/ui/kit'
import { Fact } from '@/shared/ui/Fact'
import { Fold } from '@/shared/ui/Fold'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { grid, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Crossings } from '../hooks/useCrossings'
import { isLate, lastDay, METHODS, proofForm, STATES, unproven, type Crossing, type Home } from '../lib/crossings'
import { AbroadTable, DeclarationTable, EarlierTable } from './Goods'

type Props = { c: Crossing; m: Crossings; h: Home }
const COLORS = { PREPARED: C.faint, RELEASED: C.blue, GONE: C.green, FINISHED: C.faint }

const Line = ({ c, today }: { c: Crossing; today: string }) => (
  <>
    <strong style={{ color: C.text }}>
      <Value>{c.ref}</Value>
    </strong>
    <Badge color={COLORS[c.state]}>{STATES[c.state]}</Badge>
    {isLate(c, today) && <Badge color={C.red}>The last day has passed</Badge>}
    {unproven(c) && <Badge color={C.amber}>No proof yet</Badge>}
    <Word>{c.route ? (ROUTES[c.route] ?? c.route) : 'No route chosen yet'}</Word>
    <Typed>{c.party}</Typed>
  </>
)

const Left = ({ c }: { c: Crossing }) => (
  <Fact label="Left customs on">
    {[c.left_on, c.left_paper].filter(Boolean).join(' · ') || '—'}
    {c.left_packages != null && ` (${c.left_packages} / ${c.released_packages ?? '—'})`}
  </Fact>
)
const Facts = ({ c }: { c: Crossing }) => (
  <div style={grid}>
    <Fact label="Released on">{c.released_on ?? '—'}</Fact>
    <Left c={c} />
    {c.goods.length > 0 && <Fact label="Last day given by customs">{lastDay(c) ?? '—'}</Fact>}
    {c.scenario && (
      <div style={{ fontSize: 13 }}>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Word>Why the goods leave</Word>
        </div>
        <Word>{wordOf(SCENARIOS, c.scenario)}</Word>
      </div>
    )}
    {c.earlier_ref && <Fact label="Earlier declaration">{c.earlier_ref}</Fact>}
    {c.return_of && <Fact label="First shipment">{c.return_of.ref}</Fact>}
    {c.why && (
      <Fact label="Why they come back" typed>
        {c.why}
      </Fact>
    )}
  </div>
)

const Proofs = ({ c, m, h }: Props) => (
  <Table heads={['DAY', 'HOW THE GOODS ARE RECOGNISED', 'PAPER', 'NOTE', 'BY', '']}>
    {c.proofs.map(p => (
      <tr key={p.id} style={{ opacity: p.undone_why ? 0.6 : 1 }}>
        <Td style={nowrap}>
          <Value>{p.checked_on}</Value>
        </Td>
        <Td>
          <Word>{labelIn(METHODS, p.method)}</Word>
        </Td>
        <Td>
          <Value>{p.paper_no}</Value>
        </Td>
        <Td>
          <Typed>{[p.note, p.undone_why].filter(Boolean).join(' · ')}</Typed>
        </Td>
        <Td>
          <Value>{p.by}</Value>
        </Td>
        <Td>
          {h.may && !c.closed && !p.undone_why && (
            <ReasonButton busy={m.busy} label="TAKE BACK" run={why => m.undoProof(p.id, why)} />
          )}
        </Td>
      </tr>
    ))}
  </Table>
)

/** One customs file: when its goods left, what they belong to, and how customs recognises them */
export const Row = ({ c, m, h }: Props) => (
  <Fold line={<Line c={c} today={h.today} />}>
    <Facts c={c} />
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
      {h.may && c.need_proof && !c.closed && (
        <Btn small onClick={() => m.proof.open(proofForm(c, h.today))}>
          + PROOF OF THE SAME GOODS
        </Btn>
      )}
      <Link href={`/customs/files?file=${c.file_id}`} style={{ color: C.blue, fontSize: 13 }}>
        Open the customs file
      </Link>
      <Link href={`/shipments/${c.shipment_id}`} style={{ color: C.blue, fontSize: 13 }}>
        Open the shipment
      </Link>
    </div>
    {c.goods.length > 0 && <AbroadTable c={c} today={h.today} />}
    {c.taken.length > 0 && <EarlierTable c={c} />}
    {c.declarations.length > 0 && <DeclarationTable c={c} />}
    {c.proofs.length > 0 && <Proofs {...{ c, m, h }} />}
  </Fold>
)
