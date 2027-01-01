import Link from '@/shared/lib/nav'
import { useState } from 'react'
import { labelIn, qty } from '@/features/industrial/parts'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { LoadedPermits } from '../hooks/usePermits'
import {
  authorityName,
  KINDS,
  PAPER_KINDS,
  permitForm,
  type Authority as AuthorityName,
  type Permit,
  type Use,
} from '../lib/permits'

type Props = { p: Permit; m: LoadedPermits }
const pad = { padding: 16 }

/** Its name in the language of the person; a name that was typed stays as it is */
export const Authority = ({ p, all }: { p: Permit; all: AuthorityName[] }) =>
  p.authority_name ? <Value>{p.authority_name}</Value> : <Word>{authorityName(p, all)}</Word>

/** Goods of a running shipment get the approval: a line, and exactly how much of it */
function AddGoods({ p, m }: Props) {
  const [line, setLine] = useState('')
  const [quantity, setQuantity] = useState('')
  const [key, setKey] = useState(() => crypto.randomUUID())
  const pick = (id: string) => {
    setLine(id)
    setQuantity(String(m.lines.find(l => l.id === id)?.left ?? ''))
  }
  const add = async () => {
    if (!(await m.use({ permit: p.id, line, quantity, key }))) return
    pick('')
    setKey(crypto.randomUUID())
  }
  if (!m.lines.length) return <Hint>No goods of a running shipment wait for an approval of this authority.</Hint>
  return (
    <div style={{ ...grid, alignItems: 'end' }}>
      <Field label="GOODS OF A SHIPMENT">
        <span translate="no">
          <Select
            value={line}
            onChange={pick}
            placeholder="—"
            options={m.lines.map(l => ({
              value: l.id,
              label: [l.shipment, l.item, `${qty(l.left)} ${l.uom ?? ''}`].filter(Boolean).join(' · '),
            }))}
          />
        </span>
      </Field>
      <Field label="APPROVED QUANTITY">
        <Input type="number" step="any" value={quantity} onChange={e => setQuantity(e.target.value)} />
      </Field>
      <div>
        <Btn disabled={m.busy || !line || !(Number(quantity) > 0)} onClick={() => void add()}>
          ADD THE GOODS
        </Btn>
      </div>
    </div>
  )
}

function UseRow({ u, m, may }: { u: Use; m: LoadedPermits; may: boolean }) {
  return (
    <tr style={{ opacity: u.back_why ? 0.7 : 1 }}>
      <Td style={nowrap}>
        <Value>{u.on}</Value>
      </Td>
      <Td>
        <Link href={`/shipments/${u.shipment_id}`} style={{ color: C.blue }}>
          <Value>{u.shipment}</Value>
        </Link>
      </Td>
      <Td>
        <Value>{u.item}</Value>
      </Td>
      <Td style={num}>
        <Value>{`${qty(u.quantity)} ${u.uom ?? ''}`}</Value>
      </Td>
      <Td>
        <Value>{u.by}</Value>
      </Td>
      <Td>
        {u.back_why && <Typed>{u.back_why}</Typed>}
        {!u.back_why && may && <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.back(u.id, note)} />}
      </Td>
    </tr>
  )
}

/** One permit with its goods and its papers */
export function PermitView({ p, m }: Props) {
  const may = m.home.may && !p.ended_on
  const facts = [p.holder_name, p.item, p.covers, p.paper]
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Btn small variant="ghost" onClick={() => m.open('')}>
          BACK TO THE LIST
        </Btn>
        {may && (
          <Btn small variant="ghost" onClick={() => m.form.open(permitForm(p))}>
            CHANGE
          </Btn>
        )}
        {may && <ReasonButton busy={m.busy} label="END THE PERMIT" run={note => m.end(p.id, note)} />}
      </div>
      <Card title="PERMIT">
        <div style={{ ...pad, display: 'grid', gap: 6, color: C.sec, fontSize: 13 }}>
          <strong style={{ color: C.text, fontSize: 16 }}>
            <Value>{p.no}</Value>
          </strong>
          <Word>{labelIn(KINDS, p.kind)}</Word>
          <Authority p={p} all={m.home.authorities} />
          <Typed>{facts.filter(Boolean).join(' · ')}</Typed>
          <Value>{[p.issued_on, p.valid_until].filter(Boolean).join(' / ')}</Value>
          {p.ended_on && <Typed>{`${p.ended_on} · ${p.ended_why}`}</Typed>}
        </div>
      </Card>
      <Card title="GOODS WITH THIS APPROVAL">
        {p.uses.length ? (
          <Table heads={['DAY', 'SHIPMENT', 'GOODS', 'QUANTITY', 'BY', '']}>
            {p.uses.map(u => (
              <UseRow key={u.id} {...{ u, m, may }} />
            ))}
          </Table>
        ) : (
          <Empty>No goods yet.</Empty>
        )}
        {may && !p.late && (
          <div style={pad}>
            <AddGoods p={p} m={m} />
          </div>
        )}
      </Card>
      <Card title="PAPERS">
        <div style={pad}>
          <PaperList
            papers={p.papers}
            kinds={PAPER_KINDS}
            label="Paper of the permit"
            empty="No papers yet. Keep the permit and the letters of the authority here."
            closed={!may}
            work={m.papers('PERMIT', p.id)}
          />
        </div>
      </Card>
    </div>
  )
}
