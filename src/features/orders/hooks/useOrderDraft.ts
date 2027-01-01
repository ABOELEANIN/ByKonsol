'use client'
// The order editor: a new order, or one that is taken for editing, its lines, and saving it.
import { useState, type Dispatch, type SetStateAction } from 'react'
import type { Db } from '@/infra/supabase/types'
import { recordOf } from '@/shared/lib/answers'
import { isMissingItem } from '../lib/itemRules'
import { getOrder, saveOrders } from '../data/orders'
import { freshBilling, pickBilling } from '../lib/billing'
import {
  draftOf,
  draftProblems,
  draftTotalOf,
  emptyDraft,
  nextLine,
  partyLabel,
  payloadOf,
  type Draft,
  type NewParty,
} from '../lib/orderRules'
import { KIND_LABEL, type OrderKind } from '../lib/ordersExcel'
import type { Line, Order, Party } from '../lib/ordersShared'
import type { useOrderLock } from './useOrderLock'
import type { Flash } from './useOrderList'

type Cols = Parameters<typeof draftProblems>[2]

type Lock = Pick<ReturnType<typeof useOrderLock>, 'open' | 'close'>
/** Holds the order for this person. The list can be older than the last change, so it is read again. */
async function openedOrder(supabase: Db, kind: OrderKind, id: string, lock: Lock) {
  const { error, heldBy } = await lock.open(id)
  if (error) return { wrong: error }
  if (heldBy !== undefined) return { wrong: `${heldBy} · Editing this order right now, try again later` }
  const fresh = await getOrder(supabase, kind, id)
  const now = recordOf<Order>(fresh.data)
  if (!now) lock.close()
  return { now, wrong: fresh.error?.message }
}

/** The organization on the bill of the draft: one of the list, or a new one */
const billingEdits = (kind: OrderKind, parties: Party[], setDraft: Dispatch<SetStateAction<Draft | null>>) => ({
  setBilling: (text: string) => {
    const party = parties.find(x => partyLabel(x) === text)
    setDraft(d => d && { ...d, billing: pickBilling(text, party) })
  },
  newBilling: (text: string) => setDraft(d => d && { ...d, billing: freshBilling(kind, text) }),
})

/** An order as it is typed, and what was typed for its external organization */
function useDraft(kind: OrderKind, parties: Party[]) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [newParty, setNewParty] = useState<NewParty | null>(null)
  const [partyText, setPartyText] = useState('')
  const pickParty = (text: string) => {
    setPartyText(text)
    const p = parties.find(x => partyLabel(x) === text)
    setDraft(d => d && { ...d, stakeholder_id: p?.id || '', partner_key: p?.key || '' })
  }
  const open = (d: Draft, party: string) => {
    setNewParty(null)
    setPartyText(party)
    setDraft(d)
  }
  return {
    draft,
    setDraft,
    newParty,
    setNewParty,
    partyText,
    pickParty,
    open,
    ...billingEdits(kind, parties, setDraft),
  }
}

export function useOrderDraft({
  supabase,
  kind,
  company,
  flash,
  parties,
  headCols,
  lineCols,
  isManager,
  lock,
  load,
  setBusy,
}: {
  supabase: Db
  kind: OrderKind
  company: string
  flash: Flash
  parties: Party[]
  headCols: Cols
  lineCols: Cols
  isManager: boolean
  lock: ReturnType<typeof useOrderLock>
  load: () => void
  setBusy: (busy: boolean) => void
}) {
  const { open, ...form } = useDraft(kind, parties)
  const { draft, setDraft, newParty, setNewParty } = form
  const closeDraft = () => {
    setDraft(null)
    lock.close()
  }
  const startEdit = async (row: Order) => {
    setBusy(true)
    const { now, wrong } = await openedOrder(supabase, kind, row.id, lock)
    setBusy(false)
    if (!now) return flash(wrong || 'You cannot change this order', false)
    const o: Order = { ...row, ...now, lines: [...now.lines].sort((a, b) => a.line_no - b.line_no) }
    const sp = parties.find(x => x.id === o.stakeholder_id)
    open(draftOf(o), sp ? partyLabel(sp) : o.stakeholders?.name || '')
  }

  /** Why the draft cannot be saved, or ''. */
  function wrongIn(d: Draft): string {
    const problems = draftProblems(d, newParty, headCols, lineCols)
    if (problems.length) return `Check: ${problems.join(', ')}`
    return d.lines.some(l => l.item_code.trim() && isMissingItem(l.item_code))
      ? 'Some codes are not in Goods & Services. Pick one from the list or use + NEW GOODS/SERVICE.'
      : ''
  }
  async function saveDraft() {
    if (!draft) return
    const wrong = wrongIn(draft)
    if (wrong) return flash(wrong, false)
    setBusy(true)
    if (!(await lock.keep())) return setBusy(false)
    const { error } = await saveOrders(supabase, {
      p_kind: kind,
      p_orders: [payloadOf(draft, newParty)],
      p_company: company,
    })
    setBusy(false)
    if (error) return flash(error.message, false)
    flash(
      (newParty || draft.billing.fresh) && !isManager
        ? `${KIND_LABEL[kind].one} saved. The new external organization is waiting for the Logistics Manager's approval`
        : `${KIND_LABEL[kind].one} ${draft.order_no} saved`,
    )
    closeDraft()
    setNewParty(null)
    load()
  }

  return {
    ...form,
    ...{ closeDraft, startEdit, saveDraft },
    startNew: () => open(emptyDraft(), ''),
    setLine: (i: number, patch: Partial<Line>) =>
      setDraft(d => d && { ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }),
    addLine: () => setDraft(d => d && { ...d, lines: [...d.lines, nextLine(d.lines)] }),
    removeLine: (i: number) => setDraft(d => d && { ...d, lines: d.lines.filter((_, j) => j !== i) }),
    draftTotal: draftTotalOf(draft),
  }
}
