import Link from '@/shared/lib/nav'
import { useState } from 'react'
import { Fields, type Values } from '@/features/customs/fields'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import PortPicker from '@/shared/ui/PortPicker'
import { Card, grid, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Opened } from '../hooks/useFiles'
import {
  BASIS,
  boxState,
  boxSteps,
  FILED,
  proposals,
  reasonFields,
  reasonReady,
  regimeName,
  type Box,
  type Declared,
  type GoodsLeft,
  type Whole,
} from '../lib/whole'
import { Plain } from './parts'

type Of = { m: Opened; whole: Whole }
const go: React.CSSProperties = { color: C.blue, fontSize: 13, fontWeight: 600 }
const inside: React.CSSProperties = { padding: '12px 14px', display: 'grid', gap: 12 }

/** The part of the file a declaration belongs to; asked only when the file has several */
function PartOf({ d, m, whole }: Of & { d: Declared }) {
  if (whole.parts.length < 2) return <Plain>{whole.parts[0]?.no}</Plain>
  return (
    <Td>
      <Select
        aria-label="PART OF THE FILE"
        value={d.part ?? ''}
        placeholder="Choose the part"
        disabled={m.busy || !m.home.may_prepare}
        options={whole.parts.map(p => ({ value: p.id, label: p.covers ? `${p.no} · ${p.covers}` : String(p.no) }))}
        onChange={part => void m.saveWhole({ action: 'PART', declaration: d.id, part })}
      />
    </Td>
  )
}
function DeclaredRow({ d, m, whole }: Of & { d: Declared }) {
  return (
    <tr>
      <Td style={nowrap}>
        <Link href={`/customs?declaration=${d.id}`} style={go}>
          {d.no ? <Value>{d.no}</Value> : 'DECLARATION WITHOUT A NUMBER'}
        </Link>
      </Td>
      <Plain>{d.type}</Plain>
      <Td>{regimeName(d.regime)}</Td>
      <Td>{d.status}</Td>
      <Plain>{d.containers.join(', ') || null}</Plain>
      <Td style={num}>
        <Value>{`${d.value.toLocaleString('en-US')} ${d.currency ?? ''}`}</Value>
      </Td>
      <Td>
        {d.filed_by ? <Word>{FILED[d.filed_by]}</Word> : '—'}
        {d.reason && (
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Typed>{[d.reason, d.paper].filter(Boolean).join(' · ')}</Typed>
          </div>
        )}
      </Td>
      <PartOf d={d} m={m} whole={whole} />
    </tr>
  )
}
const Declarations = ({ m, whole }: Of) => (
  <Card title="DECLARATIONS OF THE SHIPMENT">
    {whole.declarations.length ? (
      <Table
        list="customs-file-declarations"
        heads={['DECLARATION NO', 'TYPE', 'REGIME', 'STATUS', 'CONTAINERS', 'CUSTOMS VALUE', 'FILED', 'PART']}
      >
        {whole.declarations.map(d => (
          <DeclaredRow key={d.id} d={d} m={m} whole={whole} />
        ))}
      </Table>
    ) : (
      <Empty>No declaration yet</Empty>
    )}
  </Card>
)

type Ask = { label: string; button: string; busy: boolean; send: (v: Values) => Promise<boolean> }
/** A reason and its paper, and the button that writes them down */
function Reason({ label, button, busy, send }: Ask) {
  const [v, setV] = useState<Values>({ reason: '', paper: '' })
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <Fields specs={reasonFields(label)} values={v} set={part => setV(was => ({ ...was, ...part }))} />
      <div>
        <Btn small disabled={busy || !reasonReady(v)} onClick={() => void send(v)}>
          {button}
        </Btn>
      </div>
    </div>
  )
}

const GoodsRow = ({ g }: { g: GoodsLeft }) => (
  <tr>
    <Td>
      <Value>{[g.item, g.name].filter((x, i, all) => x && all.indexOf(x) === i).join(' · ')}</Value>
    </Td>
    <Td style={num}>
      <Value>{`${g.quantity} ${g.uom}`}</Value>
    </Td>
    <Td>{regimeName(g.regime)}</Td>
    <Td>
      <Word>{BASIS[g.basis]}</Word>
    </Td>
  </tr>
)
/** Goods that no declaration holds: the declarations the app proposes for them, or why they never come */
function Left({ m, whole }: Of) {
  const [never, setNever] = useState(false)
  const may = m.home.may_prepare
  const type = m.home.files.find(f => f.id === m.file.file.id)?.flow === 'FOU' ? 'ECD' : 'ICD'
  if (whole.rest)
    return (
      <Card title="GOODS WITHOUT A DECLARATION">
        <div style={inside}>
          <Word>The other goods of this shipment never come to customs.</Word>
          <Typed>
            {[whole.rest.reason, whole.rest.paper, whole.rest.on, whole.rest.by].filter(Boolean).join(' · ')}
          </Typed>
          <div>
            <Btn
              small
              variant="ghost"
              disabled={m.busy || !may}
              onClick={() => void m.saveWhole({ action: 'REST_BACK' })}
            >
              TAKE THIS BACK
            </Btn>
          </div>
        </div>
      </Card>
    )
  if (!whole.goods.length) return null
  return (
    <Card title="GOODS WITHOUT A DECLARATION">
      <Table list="customs-file-goods-left" heads={['GOODS', 'QUANTITY', 'PROPOSED REGIME', 'WHY']}>
        {whole.goods.map(g => (
          <GoodsRow key={g.id} g={g} />
        ))}
      </Table>
      <div style={inside}>
        <Hint>
          One declaration holds the goods of one regime. Start a declaration for each regime, and correct it in the form
          when the customs broker says something else.
        </Hint>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          {proposals(whole.goods).map(p => (
            <Link
              key={p.regime}
              href={`/customs?shipment=${m.file.file.shipment_id}&regime=${p.regime}`}
              style={{ ...go, display: 'flex', gap: 6 }}
            >
              <span>{type === 'ECD' ? 'START THE ECD' : 'START THE ICD'}</span>
              <span>{regimeName(p.regime)}</span>
            </Link>
          ))}
          {whole.n > 0 && (
            <Btn small variant="ghost" disabled={!may} onClick={() => setNever(!never)}>
              {never ? 'CANCEL' : 'THESE GOODS NEVER COME'}
            </Btn>
          )}
        </div>
        {never && (
          <Reason
            label="WHY THEY NEVER COME TO CUSTOMS"
            button="SAVE"
            busy={m.busy}
            send={v => m.saveWhole({ ...v, action: 'REST' })}
          />
        )}
      </div>
    </Card>
  )
}

/** The port where a container was left, and the day it is expected */
function Waits({ b, m, done }: { b: Box; m: Opened; done: () => void }) {
  const [v, setV] = useState({ port: '', day: '' })
  return (
    <div style={{ ...grid, alignItems: 'end' }}>
      <Field label="PORT WHERE IT WAS LEFT" required>
        <PortPicker value={v.port} onChange={port => setV({ ...v, port })} />
      </Field>
      <Field label="EXPECTED ARRIVAL">
        <Input type="date" value={v.day} onChange={e => setV({ ...v, day: e.target.value })} />
      </Field>
      <div>
        <Btn
          small
          disabled={m.busy || !v.port}
          onClick={async () => {
            if (await m.saveWhole({ ...v, action: 'WAITS', container: b.no })) done()
          }}
        >
          SAVE
        </Btn>
      </div>
    </div>
  )
}
function BoxRow({ b, m, asked, ask }: { b: Box; m: Opened; asked: boolean; ask: (what: string) => void }) {
  return (
    <tr>
      <Td style={nowrap}>
        <Value>{b.no}</Value>
      </Td>
      <Plain>{b.size}</Plain>
      <Plain>{b.arrived}</Plain>
      <Td>
        <Word>{boxState(b)}</Word>
        {(b.early || b.waits_at) && (
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Typed>
              {[b.waits_name ?? b.waits_at, b.waits_until, b.early?.reason, b.early?.paper].filter(Boolean).join(' · ')}
            </Typed>
          </div>
        )}
      </Td>
      <Plain>{b.left}</Plain>
      <Td>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {boxSteps(b).map(s => (
            <Btn
              key={s.action}
              small
              variant="ghost"
              disabled={m.busy || !m.home.may_prepare}
              onClick={() =>
                s.action.endsWith('_BACK') ? void m.saveWhole({ action: s.action, container: b.no }) : ask(s.action)
              }
            >
              {s.label}
            </Btn>
          ))}
          {asked && (
            <Btn small variant="ghost" onClick={() => ask('')}>
              CANCEL
            </Btn>
          )}
        </div>
      </Td>
    </tr>
  )
}
function Containers({ m, whole }: Of) {
  const [asked, setAsked] = useState<{ no: string; what: string } | null>(null)
  const b = whole.containers.find(x => x.no === asked?.no)
  if (!whole.containers.length) return null
  return (
    <Card title="CONTAINERS">
      <Table list="customs-file-containers" heads={['CONTAINER', 'SIZE', 'ARRIVED', 'STATE', 'LEFT CUSTOMS', '']}>
        {whole.containers.map(x => (
          <BoxRow
            key={x.no}
            b={x}
            m={m}
            asked={x.no === asked?.no}
            ask={what => setAsked(what ? { no: x.no, what } : null)}
          />
        ))}
      </Table>
      <div style={inside}>
        <Hint>
          A container leaves customs when everything declared for it is released. Name the containers of a declaration
          in its form.
        </Hint>
        {b && asked && (
          <section aria-label={b.no} style={{ display: 'grid', gap: 8 }}>
            <strong>
              <Value>{b.no}</Value>
            </strong>
            {asked.what === 'WAITS' ? (
              <Waits key={b.no} b={b} m={m} done={() => setAsked(null)} />
            ) : (
              <Reason
                key={b.no}
                label="WHY IT MAY LEAVE EARLIER"
                button="SAVE"
                busy={m.busy}
                send={async v => {
                  const done = await m.saveWhole({ ...v, action: 'EARLY', container: b.no })
                  if (done) setAsked(null)
                  return done
                }}
              />
            )}
          </section>
        )}
      </div>
    </Card>
  )
}

/** The whole customs file of the shipment: every declaration, the goods that are left, and the containers */
export function WholePart({ m }: { m: Opened }) {
  const { whole } = m.file
  if (!whole) return null
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {whole.asked && (
        <div role="status" style={{ color: C.text, fontSize: 13 }}>
          <Word>Logistics asked for:</Word> <Word>{regimeName(whole.asked.regime)}</Word>{' '}
          <Typed>{[whole.asked.why, whole.asked.on, whole.asked.by].filter(Boolean).join(' · ')}</Typed>
        </div>
      )}
      <Declarations m={m} whole={whole} />
      <Left key={whole.rest ? 'rest' : 'goods'} m={m} whole={whole} />
      <Containers m={m} whole={whole} />
    </div>
  )
}
