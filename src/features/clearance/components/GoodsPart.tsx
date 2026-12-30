import { Fields } from '@/features/customs/fields'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, num, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Opened } from '../hooks/useFiles'
import { say } from '../lib/files'
import {
  isOpen,
  isPast,
  lotFields,
  lotOf,
  moveFields,
  canGoOn,
  canTakeBack,
  moveKinds,
  moveName,
  newEarlier,
  newLot,
  newMove,
  origin,
  type Goods,
  type Lot,
} from '../lib/goods'
import { PLACES, ROUTES } from '../lib/words'
import { Plain } from './parts'

type Work = { m: Opened; goods: Goods }
const pad = { padding: '10px 14px' }
const buttons = { display: 'flex', gap: 6, flexWrap: 'wrap' as const }

const amount = (of: number, uom: string) => `${of.toLocaleString('en-US')} ${uom}`
export function Amount({ of, uom }: { of: number; uom: string }) {
  return (
    <Td style={{ ...nowrap, ...num }}>
      <bdi dir="ltr">
        <Value>{amount(of, uom)}</Value>
      </bdi>
    </Td>
  )
}
/** A day or an amount: one line, read from left to right in every language */
const Day = ({ children }: { children: string }) => (
  <Td style={nowrap}>
    <bdi dir="ltr">
      <Value>{children}</Value>
    </bdi>
  </Td>
)
export function Described({ lot }: { lot: Lot }) {
  const more = [lot.item_code, lot.hs_code, lot.marks].filter(Boolean).join(' · ')
  return (
    <Td style={{ color: C.text, minWidth: 180 }}>
      <Value>{lot.description}</Value>
      {more && (
        <div style={{ fontSize: 12, color: C.muted }}>
          <Value>{more}</Value>
        </div>
      )}
    </Td>
  )
}
export function LastDay({ lot }: { lot: Lot }) {
  return (
    <Td style={{ ...nowrap, color: isPast(lot, todayIso()) ? C.red : undefined }}>
      {lot.last_day || !lot.owed ? <Value>{lot.last_day ?? '—'}</Value> : <Word>Not written down yet</Word>}
    </Td>
  )
}

function LotRow({ m, lot, goods }: Work & { lot: Lot }) {
  const { may_prepare } = m.home
  const fixed = goods.released || lot.taken_over || lot.moves.length > 0
  return (
    <tr>
      <Described lot={lot} />
      <Td>
        <Word>{say(PLACES, lot.place)}</Word>
      </Td>
      <Amount of={lot.quantity} uom={lot.uom} />
      <Amount of={lot.open} uom={lot.uom} />
      <LastDay lot={lot} />
      <Td>
        <div style={buttons}>
          {moveKinds(lot).length > 0 && (
            <Btn small disabled={m.busy || !may_prepare} onClick={() => m.move.open({ lot, v: newMove(lot) })}>
              WRITE DOWN
            </Btn>
          )}
          {!fixed && (
            <>
              <Btn small variant="ghost" disabled={m.busy || !may_prepare} onClick={() => m.lot.open(lotOf(lot))}>
                EDIT
              </Btn>
              <Btn small variant="ghost" disabled={m.busy || !may_prepare} onClick={() => void m.removeLot(lot)}>
                REMOVE
              </Btn>
            </>
          )}
        </div>
      </Td>
    </tr>
  )
}

/** Before the release goods are added; after it, a next file takes them further */
function OwnButton({ m, goods, open }: Work & { open: boolean }) {
  const off = m.busy || !m.home.may_prepare
  if (open)
    return (
      <Btn small disabled={off} onClick={() => m.lot.open(newLot())}>
        + ADD GOODS
      </Btn>
    )
  if (!goods.lots.some(canGoOn)) return null
  return (
    <Btn small disabled={off} onClick={() => void m.nextFile()}>
      + NEXT CUSTOMS FILE FOR THESE GOODS
    </Btn>
  )
}

function Own({ m, goods }: Work) {
  if (!goods.opens) return null
  const open = isOpen(goods) && !goods.must_take
  const off = m.busy || !m.home.may_prepare
  return (
    <Card title="GOODS THIS FILE PUTS UNDER CUSTOMS CONTROL" right={<OwnButton m={m} goods={goods} open={open} />}>
      <div style={pad}>
        <Hint>
          The quantity is fixed when customs releases the file. From then on it stays open until each part is taken over
          or settled, with its proof. Duty and taxes are not worked out here.
        </Hint>
      </div>
      {goods.lots.length > 0 ? (
        <Table heads={['GOODS', 'WHERE', 'QUANTITY', 'OPEN QUANTITY', 'LAST DAY', '']}>
          {goods.lots.map(lot => (
            <LotRow key={lot.id} m={m} lot={lot} goods={goods} />
          ))}
        </Table>
      ) : (
        <Empty>No goods written down yet.</Empty>
      )}
      {open && goods.shipment.length > 0 && (
        <Table heads={['ON THE SHIPMENT, NOT WRITTEN DOWN YET', 'QUANTITY', '']}>
          {goods.shipment.map(s => (
            <tr key={s.id}>
              <Plain>{[s.item_code, s.description].filter(Boolean).join(' · ')}</Plain>
              <Amount of={s.quantity} uom={s.uom ?? ''} />
              <Td>
                <Btn small variant="ghost" disabled={off} onClick={() => m.lot.open(newLot(s))}>
                  ADD
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function TakenRows({ m, goods }: Work) {
  if (!goods.taken.length) return null
  return (
    <Table heads={['TAKEN OVER', 'FROM', 'QUANTITY', 'DAY', 'PROOF', '']}>
      {goods.taken.map(t => (
        <tr key={t.id} style={{ opacity: t.back ? 0.5 : 1 }}>
          <Described lot={t.lot} />
          <Plain>{origin(t.lot)}</Plain>
          <Amount of={t.quantity} uom={t.lot.uom} />
          <Day>{t.on}</Day>
          <Plain>{t.reference}</Plain>
          <Td>
            {t.back && <Hint>Taken back</Hint>}
            {!t.back && !goods.released && m.home.may_prepare && (
              <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.takeBack(t.id, note)} />
            )}
          </Td>
        </tr>
      ))}
    </Table>
  )
}
function Takes({ m, goods }: Work) {
  const from = isOpen(goods) && goods.brings.length > 0
  if (!from && !goods.taken.length) return null
  const off = m.busy || !m.home.may_prepare
  return (
    <Card
      title="GOODS THIS FILE TAKES OVER"
      right={
        from && (
          <Btn small disabled={off} onClick={() => m.lot.open(newEarlier(goods, m.file.file.earlier_ref))}>
            + EARLIER DECLARATION FROM OUTSIDE THE APP
          </Btn>
        )
      }
    >
      <div style={pad}>
        <Hint>
          {goods.must_take
            ? 'This route needs goods of an earlier file or declaration. Name them before customs releases the file.'
            : 'If the goods come from an earlier file, take them from there, so that nothing is counted twice.'}
        </Hint>
      </div>
      <TakenRows m={m} goods={goods} />
      {from && goods.can_take.length > 0 && (
        <Table heads={['CAN BE TAKEN', 'FROM', 'ROUTE', 'OPEN QUANTITY', 'LAST DAY', '']}>
          {goods.can_take.map(lot => (
            <tr key={lot.id}>
              <Described lot={lot} />
              <Plain>{origin(lot)}</Plain>
              <Td>
                <Word>{say(ROUTES, lot.account)}</Word>
              </Td>
              <Amount of={lot.open} uom={lot.uom} />
              <LastDay lot={lot} />
              <Td>
                <div style={buttons}>
                  <Btn small disabled={off} onClick={() => m.move.open({ lot, v: newMove(lot, 'TAKEN') })}>
                    TAKE
                  </Btn>
                  {lot.file_id === m.file.file.id && !lot.moves.length && (
                    <Btn small variant="ghost" disabled={off} onClick={() => void m.removeLot(lot)}>
                      REMOVE
                    </Btn>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function Movements({ m, goods }: Work) {
  const list = goods.lots.flatMap(lot => lot.moves.map(move => ({ lot, move })))
  if (!list.length) return null
  const may = !goods.closed && m.home.may_prepare
  return (
    <Card title="MOVEMENTS OF THESE GOODS">
      <Table heads={['DAY', 'WHAT HAPPENED', 'GOODS', 'QUANTITY OR LAST DAY', 'PROOF', 'NOTE', 'BY', '']}>
        {list.map(({ lot, move: x }) => (
          <tr key={x.id} style={{ opacity: x.back ? 0.5 : 1 }}>
            <Day>{x.on}</Day>
            <Td style={{ color: C.text }}>
              <Word>{moveName(x.kind)}</Word>
              {x.to && (
                <div style={{ fontSize: 12, color: C.muted }}>
                  <Value>{x.to}</Value>
                </div>
              )}
              {x.back && <Badge color={C.faint}>Taken back</Badge>}
            </Td>
            <Plain>{lot.description}</Plain>
            <Day>{x.last_day ?? amount(x.quantity ?? 0, lot.uom)}</Day>
            <Plain>{x.reference}</Plain>
            <Plain>{[x.note, x.why].filter(Boolean).join(' · ') || null}</Plain>
            <Plain>{x.by}</Plain>
            <Td>
              {may && canTakeBack(x) && (
                <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.takeBack(x.id, note)} />
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

export function GoodsPart({ m }: { m: Opened }) {
  const { goods } = m
  if (!m.file.file.route) return <Empty>The goods come after the route. Choose the route first.</Empty>
  if (!goods) return <Empty>Loading…</Empty>
  const nothing = !goods.opens && !goods.brings.length && !goods.taken.length
  if (nothing) return <Empty>The module of this route keeps its quantities. Open it from COMPLIANCE MODULES.</Empty>
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Takes m={m} goods={goods} />
      <Own m={m} goods={goods} />
      <Movements m={m} goods={goods} />
    </div>
  )
}

export function LotWindow({ m }: { m: Opened }) {
  const v = m.lot.row
  if (!v || !m.goods) return null
  return (
    <RecordWindow
      kicker="CUSTOMS FILES"
      title={v.earlier_ref === undefined ? 'GOODS OF THIS FILE' : 'GOODS OF AN EARLIER DECLARATION'}
      busy={m.busy}
      close={m.lot.close}
      save={() => void m.saveLot(v)}
    >
      <Fields specs={lotFields(m.goods, v)} values={v} set={more => m.lot.change(was => ({ ...was, ...more }))} />
    </RecordWindow>
  )
}
export function MoveWindow({ m }: { m: Opened }) {
  const at = m.move.row
  if (!at) return null
  return (
    <RecordWindow
      kicker="CUSTOMS FILES"
      title={at.v.kind === 'TAKEN' ? 'TAKE GOODS OVER' : 'GOODS UNDER CUSTOMS CONTROL'}
      busy={m.busy}
      close={m.move.close}
      save={() => void m.saveMove(at.v)}
    >
      <Fields
        specs={moveFields(at.lot, at.v)}
        values={at.v}
        set={more => m.move.change(was => ({ ...was, v: { ...was.v, ...more } }))}
      />
    </RecordWindow>
  )
}
