import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { needed, recordOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { orderQueue } from '../data/goods'
import type { Picked, Queue, QueueLine } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'

/** Lines that were ticked on PURCHASE ORDERS or SALES ORDERS */
export type Start = { kind: OrderKind; lines: string[] }

/** The ticked lines, with what is still free of each */
async function takenAlong(start: Start): Promise<Picked[]> {
  const answer = await orderQueue(createClient(), { kind: start.kind, show: 'READY', lines: start.lines })
  return (recordOf<Queue>(needed(answer))?.lines ?? []).map(line => ({ line, qty: String(line.available) }))
}

/** Said when goods of several vendors or customers were ticked on PURCHASE ORDERS or SALES ORDERS */
const onlyOne = (kind: OrderKind, name: string | null) =>
  kind === 'PO'
    ? `A shipping request has one vendor only: the goods of ${name || '—'} were taken along.`
    : `A shipping request has one customer only: the goods of ${name || '—'} were taken along.`

type Asked = {
  kind: OrderKind
  start?: Start
  refused: (why: string) => void
  /** The first line says on which terms */
  termsOf: (line: QueueLine) => void
  withWhom: (party: string) => void
}
/** The goods of a new shipping request, all of one vendor or customer: with another one they are chosen again */
export function useStartGoods({ kind, start, refused, termsOf, withWhom }: Asked) {
  const [goods, setGoods] = useState<Picked[]>([])
  const [notice, setNotice] = useState('')
  function chooseParty(id: string) {
    setGoods([])
    setNotice('')
    withWhom(id)
  }
  /** Of the ticked lines, those of the first vendor or customer are taken along */
  function bring(lines: Picked[]) {
    const first = lines[0]?.line
    if (!first?.party) return
    const own = lines.filter(p => p.line.party === first.party)
    if (own.length < lines.length) setNotice(onlyOne(kind, first.party_name))
    withWhom(first.party)
    setGoods(own)
    termsOf(first)
  }
  function choose(lines: Picked[], added?: QueueLine) {
    setGoods(lines)
    if (added && !goods.length) termsOf(added)
  }
  useEffect(() => {
    // a person who may not create this kind of shipment starts from nothing
    if (!start?.lines.length || kind !== start.kind) return
    takenAlong(start).then(bring, e => refused(errorText(e)))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, when the page opens
  }, [])
  return { goods, notice, choose, chooseParty }
}
