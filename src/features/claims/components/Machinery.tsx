import { useState } from 'react'
import { Fields } from '@/features/customs/fields'
import { downloadCsv } from '@/shared/lib/download'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useMachines, type Machines } from '../hooks/useMachines'
import { labelIn, money } from '../lib/claims'
import {
  chargeForm,
  longerFields,
  MACHINE_KINDS,
  machineForm,
  machinesFile,
  isElsewhere,
  openCharge,
  PURPOSES,
  waysOut,
  WAYS_OUT,
  type Machine,
  type MachineForm,
  type MachinesHome,
} from '../lib/machines'
import { Balance, Moves, MoveWindow } from './MachineMoves'
import { FormWindow } from './parts'

const Amount = ({ n, color }: { n: number | null; color?: string }) => (
  <Td style={{ ...num, color }}>
    <Value>{n === null ? '—' : money(n)}</Value>
  </Td>
)

function Payments({ x, m }: { x: Machine; m: Machines }) {
  if (!x.payments.length) return <Hint>No charge was paid yet.</Hint>
  return (
    <Table heads={['DAY', 'AMOUNT', 'CUSTOMS RECEIPT', 'BY', '']}>
      {x.payments.map(p => (
        <tr key={p.id} style={{ opacity: p.undone_why ? 0.6 : 1 }}>
          <Td style={nowrap}>
            <Value>{p.paid_on}</Value>
          </Td>
          <Amount n={p.amount} />
          <Td>
            <Value>{p.receipt}</Value>
            {p.undone_why && (
              <div style={{ color: C.faint, fontSize: 12 }}>
                <Word>Taken back:</Word> <Typed>{p.undone_why}</Typed>
              </div>
            )}
          </Td>
          <Td>
            <Value>{p.by || ''}</Value>
          </Td>
          <Td>
            {!p.undone_why && <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.undoPayment(p.id, note)} />}
          </Td>
        </tr>
      ))}
    </Table>
  )
}

/** Every longer stay that customs allowed; the last one that holds gives the day */
function LongerStays({ x, m }: { x: Machine; m: Machines }) {
  if (!x.extensions.length) return null
  return (
    <Table heads={['MAY STAY UNTIL', 'APPROVAL', 'DAY OF THE APPROVAL', 'NOTE', 'BY', '']}>
      {x.extensions.map(e => (
        <tr key={e.id} style={{ opacity: e.undone_why ? 0.6 : 1 }}>
          <Td style={nowrap}>
            <Value>{e.until_day}</Value>
          </Td>
          <Td>
            <Value>{e.permit_no}</Value>
          </Td>
          <Td style={nowrap}>
            <Value>{e.decided_on}</Value>
          </Td>
          <Td>
            <Typed>{e.undone_why ?? e.note ?? ''}</Typed>
          </Td>
          <Td>
            <Value>{e.by || ''}</Value>
          </Td>
          <Td>
            {!e.undone_why && <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.undoLonger(e.id, note)} />}
          </Td>
        </tr>
      ))}
    </Table>
  )
}

function Whereabouts({ x }: { x: Machine }) {
  return (
    <Td style={nowrap}>
      {x.left_on ? (
        <>
          <Word>{labelIn(WAYS_OUT, x.left_how || '')}</Word>
          <div>
            <Value>
              {x.left_on} · {x.left_ref}
            </Value>
          </div>
        </>
      ) : (
        <>
          {x.missing ? <span style={{ color: C.red }}>Missing</span> : <Word>In the country</Word>}
          {x.place && (
            <div>
              <Value>{x.place}</Value>
            </div>
          )}
          {x.until && (
            <div style={{ color: x.until < todayIso() ? C.red : C.faint }}>
              <Word>Has to leave by</Word> <Value>{x.until}</Value>
            </div>
          )}
        </>
      )}
    </Td>
  )
}

/** Only a temporary release pays a share of the duty by the month; in a zone nothing is charged */
const isTemporary = (x: Machine) => x.regime === 'TEMP_ADMISSION' || x.regime === 'TEMP_IMPORT'

function Guarantees({ x }: { x: Machine }) {
  if (!x.guarantees.length) return null
  return (
    <div style={{ color: C.sec }}>
      <Word>Guarantees of the import:</Word>{' '}
      <Value>{x.guarantees.map(g => [g.no, g.issuer].filter(Boolean).join(' · ')).join(', ')}</Value>
    </div>
  )
}

/** What customs released it for, and the place it approved */
function Approved({ x }: { x: Machine }) {
  if (!x.purpose && !x.allowed_place) return null
  return (
    <div style={{ color: C.sec }}>
      {x.purpose && <Word>{labelIn(PURPOSES, x.purpose)}</Word>}{' '}
      {x.allowed_place && (
        <>
          <Word>Approved place:</Word> <Value>{x.allowed_place}</Value>
        </>
      )}
      {!x.left_on && isElsewhere(x) && (
        <div role="status" style={{ color: C.red }}>
          It is not at the place that customs approved. Ask customs before it stays there.
        </div>
      )}
    </div>
  )
}

function More({ x, m }: { x: Machine; m: Machines }) {
  return (
    <>
      {x.charge === null && isTemporary(x) && (
        <Hint>The charge is unknown: the import line has no duty, or there is no rule for the day of its release.</Hint>
      )}
      {x.note && <Typed>{x.note}</Typed>}
      <Approved x={x} />
      <Guarantees x={x} />
      <Moves x={x} />
      <LongerStays x={x} m={m} />
      <Payments x={x} m={m} />
      <div style={{ marginTop: 10, display: 'flex', gap: 6 }}>
        {!x.left_on && (
          <Btn
            small
            variant="ghost"
            onClick={() => m.longer.open({ machine_id: x.id, until_day: '', permit_no: '', decided_on: todayIso() })}
          >
            LONGER STAY
          </Btn>
        )}
        {!x.left_on && (
          <Btn
            small
            variant="ghost"
            onClick={() =>
              m.move.open({ machine_id: x.id, kind: x.missing ? 'FOUND' : 'MOVED', happened_on: todayIso() })
            }
          >
            WHERE IT IS
          </Btn>
        )}
        <ReasonButton busy={m.busy} label="TAKE OUT" run={note => m.remove(x.id, note)} />
      </div>
    </>
  )
}

const share = (x: Machine) => (x.share_pct === null ? '—' : `${Number(x.share_pct)} %`)

/** The kind, how many pieces, and the numbers it is known by */
const What = ({ x }: { x: Machine }) => (
  <div style={{ color: C.faint, fontSize: 12 }}>
    <Word>{labelIn(MACHINE_KINDS, x.kind)}</Word>
    {x.units !== 1 && <Value>{` · ${x.units} ${x.uom ?? ''}`}</Value>}
    {(x.serial_no || x.asset_code) && <Value> · {[x.serial_no, x.asset_code].filter(Boolean).join(' · ')}</Value>}
  </div>
)

function Row({ x, m, open, toggle }: { x: Machine; m: Machines; open: boolean; toggle: () => void }) {
  const left = openCharge(x)
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{x.name}</Value>
          <What x={x} />
        </Td>
        <Td style={nowrap}>
          <Value>
            {x.declaration_no || '—'} / {x.line_no}
          </Value>
          <div>
            <Value>{x.released_on}</Value>
          </div>
        </Td>
        <Whereabouts x={x} />
        <Amount n={x.duty} />
        <Td style={num}>
          <Value>{x.months ?? '—'}</Value>
        </Td>
        <Td style={num}>
          <Value>{share(x)}</Value>
        </Td>
        <Amount n={x.charge} />
        <Amount n={x.paid} />
        <Td style={{ ...num, color: left ? C.amber : C.text }}>
          <Value>
            {left === null ? '—' : money(left)} {x.currency}
          </Value>
        </Td>
        <Td>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Btn small variant="ghost" onClick={toggle}>
              {open ? 'CLOSE' : 'OPEN'}
            </Btn>
            <Btn small variant="ghost" onClick={() => m.charge.open(chargeForm(x, todayIso()))}>
              RECORD PAYMENT
            </Btn>
            <Btn small variant="ghost" onClick={() => m.machine.open(machineForm(x))}>
              EDIT
            </Btn>
          </div>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={10} style={{ padding: '10px 14px' }}>
            <More x={x} m={m} />
          </td>
        </tr>
      )}
    </>
  )
}

function LineBox({ f, h, pick }: { f: MachineForm; h: MachinesHome; pick: (line: string) => void }) {
  return (
    <Field label="IMPORT LINE" required>
      <Select
        value={f.line_id}
        onChange={pick}
        placeholder="Choose"
        options={h.lines.map(l => ({
          value: l.line_id,
          label: `${l.declaration_no || '—'} / ${l.line_no} · ${l.description || ''} · ${l.released_on} · ${l.left} ${l.uom ?? ''}`,
        }))}
      />
      {!h.lines.length && <Hint>No import line has pieces that are not in the list yet.</Hint>}
    </Field>
  )
}

type Typed = Exclude<keyof MachineForm, 'id' | 'line_id' | 'kind' | 'left_how' | 'purpose'>

function MachineWindow({ m, h }: { m: Machines; h: MachinesHome }) {
  const { row: f, change, close } = m.machine
  if (!f) return null
  const box = (key: Typed, max: number, type?: string) => (
    <Input type={type} maxLength={max} value={f[key]} onChange={e => change(x => ({ ...x, [key]: e.target.value }))} />
  )
  return (
    <FormWindow title={f.id ? 'EDIT MACHINE' : 'NEW MACHINE'} busy={m.busy} close={close} save={() => m.save(f)}>
      <div style={grid}>
        {!f.id && <LineBox f={f} h={h} pick={line_id => change(x => ({ ...x, line_id }))} />}
        <Field label="NAME" required>
          {box('name', 200)}
        </Field>
        <Field label="KIND" required>
          <Select value={f.kind} onChange={kind => change(x => ({ ...x, kind }))} options={MACHINE_KINDS} />
        </Field>
        <Field label="PIECES">{box('units', 20, 'number')}</Field>
        <Field label="SERIAL NUMBER">{box('serial_no', 100)}</Field>
        <Field label="ASSET CODE">{box('asset_code', 100)}</Field>
        <Field label="NUMBER OF THE PERMIT">{box('permit_no', 100)}</Field>
        <Field label="PERMIT HOLDS UNTIL">{box('approved_until', 10, 'date')}</Field>
        <Field label="PURPOSE OF THE STAY">
          <Select
            value={f.purpose}
            onChange={purpose => change(x => ({ ...x, purpose }))}
            placeholder="Choose"
            options={PURPOSES}
          />
        </Field>
        <Field label="PLACE THAT CUSTOMS APPROVED">{box('allowed_place', 200)}</Field>
        {f.id && (
          <>
            <Field label="HOW IT LEFT">
              <Select
                value={f.left_how}
                onChange={left_how => change(x => ({ ...x, left_how }))}
                placeholder="In the country"
                options={waysOut(h.by_declaration, f.left_how)}
              />
            </Field>
            <Field label="LEFT ON">{box('left_on', 10, 'date')}</Field>
            <Field label={f.left_how === 'DISPOSED' ? 'APPROVAL OF CUSTOMS' : 'CUSTOMS DECLARATION'}>
              {box('left_ref', 200)}
            </Field>
          </>
        )}
        <Field label="NOTE">{box('note', 2000)}</Field>
      </div>
      <Hint>
        Leave the pieces empty to take all that are left of the import line. A machine with a serial number of its own
        is one piece.
      </Hint>
      {f.id && h.by_declaration && (
        <Hint>
          A machine that is exported again needs an export declaration whose goods come from its own import line. One
          that stays for good is released in Customs obligations.
        </Hint>
      )}
      <Hint>Passenger cars and yachts have another charge: do not enter them here.</Hint>
    </FormWindow>
  )
}

function ChargeWindow({ m }: { m: Machines }) {
  const { row: f, change, close } = m.charge
  if (!f) return null
  return (
    <FormWindow title="RECORD PAYMENT" busy={m.busy} close={close} save={() => m.pay(f)}>
      <div style={grid}>
        <Field label="DAY">
          <Input type="date" value={f.paid_on} onChange={e => change(x => ({ ...x, paid_on: e.target.value }))} />
        </Field>
        <Field label="AMOUNT" required>
          <Input
            type="number"
            min={0}
            step="any"
            value={f.amount}
            onChange={e => change(x => ({ ...x, amount: e.target.value }))}
          />
        </Field>
        <Field label="CUSTOMS RECEIPT" required>
          <Input value={f.receipt} maxLength={200} onChange={e => change(x => ({ ...x, receipt: e.target.value }))} />
        </Field>
      </div>
      <Hint>Enter what the receipt of customs says, also when it differs from the charge that the app works out.</Hint>
    </FormWindow>
  )
}

function LongerWindow({ m }: { m: Machines }) {
  const { row: f, change, close } = m.longer
  if (!f) return null
  return (
    <FormWindow title="LONGER STAY" busy={m.busy} close={close} save={() => m.saveLonger(f)}>
      <Fields specs={longerFields} values={f} set={part => change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}

/** Machinery released temporarily: what each month in the country costs, what was paid, and what is open */
export function Machinery({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const m = useMachines(flash)
  const [open, setOpen] = useState('')
  const h = m.home
  if (!h) return <Waiting why={m.why} again={m.load} />
  return (
    <Card
      title="MACHINERY AND TOOLS UNDER SUSPENDED DUTY"
      right={
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {h.on && (
            <Btn small onClick={() => m.machine.open(machineForm())}>
              + NEW MACHINE
            </Btn>
          )}
          {h.machines.length > 0 && (
            <Btn small variant="ghost" onClick={() => downloadCsv('machinery', machinesFile(h.machines))}>
              DOWNLOAD
            </Btn>
          )}
        </div>
      }
    >
      <NoAnswer why={m.why} again={m.load} />
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Machinery that customs released temporarily pays a share of its duty for each month or part of a month, up to
          a limit per year. A year is counted from the release. In a free zone or an economic zone nothing is charged by
          the month.
        </Hint>
        {h.unconfirmed && <Hint>The rates come from a law that nobody confirmed yet. See LEGAL SOURCES.</Hint>}
        {!h.on && (
          <Hint>
            Switch on Temporary admission, Temporary release, Free zones or Economic zones in Settings to record
            machinery.
          </Hint>
        )}
      </div>
      {h.machines.length === 0 ? (
        <Empty>No machinery yet.</Empty>
      ) : (
        <Table
          list="machinery"
          ownFile
          heads={[
            ...['MACHINE', 'IMPORT', 'STATUS', 'DUTY', 'MONTHS', 'SHARE OF THE DUTY'],
            ...['CHARGE', 'PAID', 'STILL OPEN', ''],
          ]}
        >
          {h.machines.map(x => (
            <Row key={x.id} x={x} m={m} open={open === x.id} toggle={() => setOpen(open === x.id ? '' : x.id)} />
          ))}
        </Table>
      )}
      <Balance list={h.balance} />
      <MachineWindow m={m} h={h} />
      <ChargeWindow m={m} />
      <LongerWindow m={m} />
      <MoveWindow m={m} />
    </Card>
  )
}
