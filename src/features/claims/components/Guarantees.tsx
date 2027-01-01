import Link from '@/shared/lib/nav'
import { useState } from 'react'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { downloadCsv } from '@/shared/lib/download'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Input, inputStyle, Select, Td } from '@/shared/ui/kit'
import type { Claims } from '../hooks/useClaims'
import {
  COMPONENTS,
  GUARANTEE_KINDS,
  guaranteeForm,
  guaranteeStatus,
  newGuarantee,
  labelIn,
  money,
  MOVES,
  SCHEMES,
  withCover,
  type Guarantee,
  type GuaranteeForm,
  type Move,
  type Payment,
} from '../lib/claims'
import { guaranteesFile } from '../lib/files'
import { LetterWaits } from '@/features/industrial/letters'
import { PAPER_KINDS } from '@/features/industrial/parts'
import { PaperList } from '@/shared/ui/PaperList'
import { Card, grid, Hint, nowrap, num, Table, Tick, Typed, Value, Word } from '@/shared/ui/register'
import { FormWindow } from './parts'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'

const MOVE_NAMES = [...MOVES, { value: 'REVERSAL', label: 'Reversed' }]

const canGoBack = (g: Guarantee, x: Move) => !g.ended_on && !x.reversed && ['USE', 'RELEASE', 'CLAIM'].includes(x.kind)

function Moves({ g, m }: { g: Guarantee; m: Claims }) {
  return (
    <Table heads={['DAY', 'WHAT', 'AMOUNT', 'DECLARATION', 'REFERENCE', '']}>
      {g.moves.map((x: Move) => (
        <tr key={x.id} style={{ opacity: x.reversed || x.kind === 'REVERSAL' ? 0.6 : 1 }}>
          <Td style={nowrap}>
            <Value>{x.moved_on}</Value>
          </Td>
          <Td>
            <Word>{labelIn(MOVE_NAMES, x.kind)}</Word>
            {x.component && (
              <>
                {' · '}
                <Word>{labelIn(COMPONENTS, x.component)}</Word>
              </>
            )}{' '}
            {x.reversed && <Badge>REVERSED</Badge>}
          </Td>
          <Td style={num}>
            <Value>{x.new_expiry || money(x.amount)}</Value>
          </Td>
          <Td>
            <Value>{x.declaration_no || '—'}</Value>
          </Td>
          <Td>
            <Typed>{[x.other, x.reference, x.note].filter(Boolean).join(' · ') || '—'}</Typed>
          </Td>
          <Td>{canGoBack(g, x) && <ReasonButton busy={m.busy} run={note => m.reverseMove(x.id, g.id, note)} />}</Td>
        </tr>
      ))}
    </Table>
  )
}

const STATUS_COLORS = { Active: C.green, 'Partially released': C.blue, Expired: C.red, Closed: C.faint }
/** Active, partially released, expired or closed; and how it was closed */
function StatusBadge({ g }: { g: Guarantee }) {
  const status = guaranteeStatus(g, todayIso())
  return (
    <>
      <Badge color={STATUS_COLORS[status]}>{status}</Badge> {g.ended_how === 'CANCELLED' && <Word>Given back</Word>}
      {g.replaced_with && (
        <>
          <Word>Replaced</Word> <Value>{g.replaced_with}</Value>
        </>
      )}
    </>
  )
}

/** What the guarantee stands for; nothing ticked is everything */
const Covers = ({ covers, set }: { covers: string; set: (covers: string) => void }) => (
  <Field label="WHAT IT COVERS">
    {COMPONENTS.map(c => (
      <Tick key={c.value} on={covers.split(',').includes(c.value)} set={on => set(withCover(covers, c.value, on))}>
        {c.label}
      </Tick>
    ))}
    <Hint>Nothing ticked means everything.</Hint>
  </Field>
)

/** A change that counts only when another person approved it */
function Waits({ g, m }: { g: Guarantee; m: Claims }) {
  if (!g.waits) return null
  const { id, kind, amount, mine, own_ok, by } = g.waits
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, marginTop: 4 }}>
      <Badge color={C.orange}>Waits for a second person</Badge> <Word>{labelIn(MOVE_NAMES, kind)}</Word>
      <Value>{[amount === null ? '' : money(amount), by].filter(Boolean).join(' · ')}</Value>
      {mine && (
        <Btn small variant="ghost" color={C.red} disabled={m.busy} onClick={() => void m.takeBack(id)}>
          TAKE BACK
        </Btn>
      )}
      {(!mine || own_ok) && (
        <Link href="/approvals" style={{ color: C.blue }}>
          APPROVALS
        </Link>
      )}
    </div>
  )
}

function Row({ g, m }: { g: Guarantee; m: Claims }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{g.guarantee_no}</Value>
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Word>{labelIn(GUARANTEE_KINDS, g.kind)}</Word> · <Word>{labelIn(SCHEMES, g.scheme)}</Word>
            {g.issuer && (
              <>
                {' · '}
                <Value>{g.issuer}</Value>
              </>
            )}
          </div>
          <Waits g={g} m={m} />
        </Td>
        <Td style={num}>
          <Value>
            {money(g.amount)} {g.currency}
          </Value>
        </Td>
        <Td style={num}>
          <Value>{money(g.used)}</Value>
        </Td>
        <Td style={num}>
          <Value>{money(g.amount - g.used)}</Value>
        </Td>
        <Td style={nowrap}>
          <Value>{g.last_day || '—'}</Value> <StatusBadge g={g} />
        </Td>
        <Td>
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            {!g.ended_on && !g.waits && (
              <>
                <Btn small onClick={() => m.move.open(g)}>
                  USE OR RELEASE
                </Btn>
                <Btn small variant="ghost" onClick={() => m.guarantee.open(guaranteeForm(g))}>
                  EDIT
                </Btn>
              </>
            )}
            <Btn small variant="ghost" onClick={() => setOpen(!open)}>
              HISTORY
            </Btn>
          </div>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={6} style={{ background: C.bg, padding: '4px 14px 12px' }}>
            {g.moves.length > 0 && <Moves g={g} m={m} />}
            <PaperList
              papers={g.papers}
              kinds={PAPER_KINDS}
              work={m.papers('GUARANTEE', g.id)}
              label="Paper of this guarantee"
              empty="No papers yet."
            />
          </td>
        </tr>
      )}
    </>
  )
}

function Guarantees({ m, list }: { m: Claims; list: Guarantee[] }) {
  return (
    <Card
      title="GUARANTEES"

      right={
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn small onClick={() => m.guarantee.open(newGuarantee)}>
            + NEW GUARANTEE
          </Btn>
          {list.length > 0 && (
            <Btn small variant="ghost" onClick={() => downloadCsv('guarantees', guaranteesFile(list))}>
              DOWNLOAD
            </Btn>
          )}
        </div>
      }
    >
      {list.length === 0 ? (
        <Empty>No guarantees yet.</Empty>
      ) : (
        <Table list="guarantees" ownFile heads={['GUARANTEE', 'AMOUNT', 'IN USE', 'FREE', 'LAST DAY', '']}>
          {list.map(g => (
            <Row key={g.id} g={g} m={m} />
          ))}
        </Table>
      )}
    </Card>
  )
}

function GuaranteeWindow({ m }: { m: Claims }) {
  const { row: g, change, close } = m.guarantee
  if (!g) return null
  const set = (part: Partial<GuaranteeForm>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow
      title={g.id ? 'EDIT GUARANTEE' : 'NEW GUARANTEE'}
      busy={m.busy}
      close={close}
      save={() => m.saveGuarantee(g)}
    >
      <div style={grid}>
        <Field label="GUARANTEE NUMBER" required>
          <Input value={g.guarantee_no} maxLength={100} onChange={e => set({ guarantee_no: e.target.value })} />
        </Field>
        <Field label="KIND">
          <Select value={g.kind} onChange={kind => set({ kind })} options={GUARANTEE_KINDS} />
        </Field>
        <Field label="GIVEN BY">
          <Input value={g.issuer} maxLength={200} onChange={e => set({ issuer: e.target.value })} />
        </Field>
        <Field label="IN FAVOUR OF">
          <Input value={g.beneficiary} maxLength={200} onChange={e => set({ beneficiary: e.target.value })} />
        </Field>
        <Field label="FOR">
          <Select value={g.scheme} onChange={scheme => set({ scheme })} options={SCHEMES} />
        </Field>
        <Field label="AMOUNT" required>
          <Input type="number" min={0} step="any" value={g.amount} onChange={e => set({ amount: e.target.value })} />
        </Field>
        <Field label="CURRENCY" required>
          <CurrencySelect style={inputStyle} value={g.currency} onChange={currency => set({ currency })} />
        </Field>
        <Field label="FIRST DAY" required>
          <Input type="date" value={g.issued_on} onChange={e => set({ issued_on: e.target.value })} />
        </Field>
        <Field label="LAST DAY">
          <Input type="date" value={g.expires_on} onChange={e => set({ expires_on: e.target.value })} />
        </Field>
        <Field label="RENEW ON">
          <Input type="date" value={g.renew_on} onChange={e => set({ renew_on: e.target.value })} />
        </Field>
        <Field label="CHARGES OF THE BANK">
          <Input type="number" min={0} step="any" value={g.charges} onChange={e => set({ charges: e.target.value })} />
        </Field>
      </div>
      <Covers covers={g.covers} set={covers => set({ covers })} />
      <Field label="NOTE">
        <Input value={g.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
      </Field>
    </FormWindow>
  )
}

type Step = Record<
  'kind' | 'amount' | 'component' | 'declaration_id' | 'new_expiry' | 'other_id' | 'reference' | 'note',
  string
>
type Boxes = { m: Claims; g: Guarantee; f: Step; set: (part: Partial<Step>) => void }

const AmountBox = ({ f, set, label = 'AMOUNT' }: Boxes & { label?: string }) => (
  <Field label={label} required>
    <Input type="number" min={0} step="any" value={f.amount} onChange={e => set({ amount: e.target.value })} />
  </Field>
)

/** A use, a release or a claim of customs: an amount, what it stands for and the declaration */
function Secured(p: Boxes) {
  const { m, g, f, set } = p
  const declarations = (m.lines.PAY || []).map((d: Payment) => ({
    value: d.declaration_id,
    label: `${d.declaration_no || '—'} · ${d.regime}`,
  }))
  return (
    <>
      <AmountBox {...p} />
      <Field label="THE AMOUNT STANDS FOR" required={!!g.covers}>
        <Select
          value={f.component}
          onChange={component => set({ component })}
          options={COMPONENTS.filter(c => !g.covers || g.covers.includes(c.value))}
          placeholder={g.covers ? 'Choose' : 'Not divided'}
        />
      </Field>
      <Field label="IMPORT DECLARATION">
        <Select
          value={f.declaration_id}
          onChange={declaration_id => set({ declaration_id })}
          options={declarations}
          placeholder="None"
        />
      </Field>
    </>
  )
}

const NewLastDay = ({ f, set }: Boxes) => (
  <Field label="NEW LAST DAY" required>
    <Input type="date" value={f.new_expiry} onChange={e => set({ new_expiry: e.target.value })} />
  </Field>
)

/** The guarantee that takes over what this one secures */
const TakesOver = ({ m, g, f, set }: Boxes) => (
  <Field label="THE NEW GUARANTEE" required>
    <Select
      value={f.other_id}
      onChange={other_id => set({ other_id })}
      placeholder="Choose"
      options={(m.home?.guarantees ?? [])
        .filter(x => x.id !== g.id && !x.ended_on && x.currency === g.currency)
        .map(x => ({ value: x.id, label: `${x.guarantee_no} · ${money(x.amount - x.used)} ${x.currency}` }))}
    />
  </Field>
)

const NewAmount = (p: Boxes) => <AmountBox {...p} label="NEW AMOUNT" />
const BOXES: Record<string, (p: Boxes) => React.ReactNode> = {
  ...{ USE: Secured, RELEASE: Secured, CLAIM: Secured, EXTEND: NewLastDay, AMEND: NewAmount, REPLACE: TakesOver },
}
const HINTS: Record<string, string> = {
  CLAIM:
    'The amount leaves the guarantee. It pays nothing here: enter the payment with the duty or the settlement it is for.',
  REPLACE: 'Everything this guarantee still secures moves to the new one, amount by amount.',
  CANCEL: 'Only a guarantee that secures nothing any more can be given back.',
}
const EMPTY: Step = {
  ...{ kind: 'USE', amount: '', component: '', declaration_id: '', new_expiry: '', other_id: '' },
  ...{ reference: '', note: '' },
}

/** One step of a guarantee. It is mounted for one guarantee, so its boxes start empty each time. */
function MoveForm({ m, g }: { m: Claims; g: Guarantee }) {
  const [f, setF] = useState(EMPTY)
  const [day, setDay] = useState(todayIso())
  const set = (part: Partial<Step>) => setF({ ...f, ...part })
  const More = BOXES[f.kind]
  return (
    <FormWindow
      title={g.guarantee_no}
      busy={m.busy}
      close={m.move.close}
      save={() => m.saveMove({ ...f, guarantee_id: g.id, moved_on: day })}
    >
      <Hint>
        {HINTS[f.kind] ??
          'Duty stays guaranteed until customs releases it. An export alone does not free the guarantee.'}
      </Hint>
      {!m.lines.PAY && <NoAnswer why={m.linesWhy} again={() => m.loadLines('PAY')} />}
      <div style={grid}>
        <Field label="WHAT">
          <Select value={f.kind} onChange={kind => set({ kind })} options={MOVES} />
        </Field>
        {More && <More m={m} g={g} f={f} set={set} />}
        <Field label="DAY">
          <Input type="date" value={day} onChange={e => setDay(e.target.value)} />
        </Field>
        <Field label="REFERENCE" required={f.kind !== 'USE'}>
          <Input value={f.reference} maxLength={200} onChange={e => set({ reference: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </FormWindow>
  )
}
const MoveWindow = ({ m }: { m: Claims }) => (m.move.row ? <MoveForm key={m.move.row.id} m={m} g={m.move.row} /> : null)

/** The tab with its windows */
export const GuaranteesTab = ({ m, list }: { m: Claims; list: Guarantee[] }) => (
  <>
    <LetterWaits waits={m.home?.waits} />
    <Guarantees m={m} list={list} />
    <GuaranteeWindow m={m} />
    <MoveWindow m={m} />
  </>
)
