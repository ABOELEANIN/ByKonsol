import Link from '@/shared/lib/nav'
import { ROUTES } from '@/features/clearance/parts'
import { labelIn, qty } from '@/features/industrial/parts'
import { Badge, Btn, C, Td } from '@/shared/ui/kit'
import { Fact } from '@/shared/ui/Fact'
import { Fold } from '@/shared/ui/Fold'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { grid, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { TransitWork } from '../hooks/useTransit'
import { isMissing, officeOf, planForm, STATES, STEP_KINDS, stepForm, type Home, type Transit } from '../lib/transit'

type Props = { t: Transit; m: TransitWork; h: Home }
const COLORS = { PREPARED: C.faint, ON_THE_WAY: C.blue, ARRIVED: C.green }
const list = (values: (string | null)[]) => values.filter(Boolean).join(', ') || '—'

const Line = ({ t }: { t: Transit }) => (
  <>
    <strong style={{ color: C.text }}>
      <Value>{t.ref}</Value>
    </strong>
    <Badge color={COLORS[t.state]}>{STATES[t.state]}</Badge>
    {t.late > 0 && <Badge color={t.state === 'ARRIVED' ? C.amber : C.red}>{`Days late: ${t.late}`}</Badge>}
    <Word>{ROUTES[t.route] ?? t.route}</Word>
    <span>
      <Word>From:</Word> <Value>{officeOf(t.origin_office, t.origin_name)}</Value>
    </span>
    <span>
      <Word>To:</Word> <Value>{officeOf(t.destination_office, t.destination_name)}</Value>
    </span>
  </>
)

const Facts = ({ t }: { t: Transit }) => (
  <div style={grid}>
    <Fact label="Left on">{t.left_on ?? t.departs_on ?? '—'}</Fact>
    <Fact label="Expected by">{t.expected_on ?? '—'}</Fact>
    <Fact label="Arrived on">{t.arrived_on ?? '—'}</Fact>
    <Fact label="Last day given by customs">{t.last_day ?? '—'}</Fact>
    <Fact label="Customs declarations">{list(t.declarations)}</Fact>
    <Fact label="Guarantees">{list(t.guarantees)}</Fact>
    <Fact label="Containers and seals">
      {list(t.units.map(u => [u.container_no, u.seal_no].filter(Boolean).join(' / ')))}
    </Fact>
    <Fact label="Vehicles and drivers">{list([...t.vehicles, ...t.units.map(u => u.driver)])}</Fact>
    <Fact label="Road that customs approved" typed>
      {t.road ?? '—'}
    </Fact>
  </div>
)

const Goods = ({ t }: { t: Transit }) => (
  <Table heads={['GOODS', 'SENT', 'NOT ARRIVED']}>
    {t.goods.map(g => (
      <tr key={g.id}>
        <Td style={{ color: C.text }}>
          <Typed>{g.description}</Typed> <Value>{g.item_code}</Value>
        </Td>
        <Td style={num}>
          <Value>{`${qty(g.quantity)} ${g.uom}`}</Value>
        </Td>
        <Td style={num}>
          <Value>{`${qty(g.open)} ${g.uom}`}</Value>
        </Td>
      </tr>
    ))}
  </Table>
)

const Steps = ({ t, m, h }: Props) => (
  <Table heads={['DAY', 'WHAT WAS DONE', 'PAPER', 'ANSWER', 'BY', '']}>
    {t.steps.map(s => (
      <tr key={s.id} style={{ opacity: s.undone_why ? 0.6 : 1 }}>
        <Td style={nowrap}>
          <Value>{s.happened_on}</Value>
        </Td>
        <Td>
          <Word>{labelIn(STEP_KINDS, s.kind)}</Word>
        </Td>
        <Td>
          <Value>{s.reference}</Value>
        </Td>
        <Td>
          <Typed>{[s.note, s.undone_why].filter(Boolean).join(' · ')}</Typed>
        </Td>
        <Td>
          <Value>{s.by}</Value>
        </Td>
        <Td>
          {h.may && !s.undone_why && (
            <ReasonButton busy={m.busy} label="TAKE BACK" run={why => m.undoStep(s.id, why)} />
          )}
        </Td>
      </tr>
    ))}
  </Table>
)

/** One transit: its plan, its goods, and what was done when they did not arrive */
export const TransitRow = ({ t, m, h }: Props) => (
  <Fold start={isMissing(t)} line={<Line t={t} />}>
    <Facts t={t} />
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      {h.may && !t.closed && (
        <Btn small onClick={() => m.plan.open(planForm(t))}>
          PLAN
        </Btn>
      )}
      {h.may && (
        <Btn small variant="ghost" onClick={() => m.step.open(stepForm(t, h.today))}>
          WRITE DOWN A STEP
        </Btn>
      )}
      <Link href={`/customs/files?file=${t.file_id}`} style={{ color: C.blue, fontSize: 13 }}>
        Open the customs file
      </Link>
    </div>
    {t.goods.length > 0 && <Goods t={t} />}
    {t.steps.length > 0 && <Steps {...{ t, m, h }} />}
  </Fold>
)
