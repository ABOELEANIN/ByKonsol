'use client'
// The order editor: a new order, or one that is taken for editing, its lines, and saving it.
import { useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { recordOf } from '@/shared/lib/answers'
import { isMissingItem } from '../components/ItemCell'
import { getOrder, saveOrders } from '../data/orders'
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
  const closeDraft = () => {
    setDraft(null)
    lock.close()
  }
  const startEdit = async (row: Order) => {
    setBusy(true)
    const r = await lock.open(row.id)
    // the list can be older than the last change, so the editor starts from the order as it is now
    const fresh = r.error || r.heldBy !== undefined ? null : await getOrder(supabase, kind, row.id)
    setBusy(false)
    const now = recordOf<Order>(fresh?.data)
    if (!now) {
      if (fresh) lock.close()
      const held = r.heldBy !== undefined ? `${r.heldBy} · Editing this order right now, try again later` : ''
      flash(r.error || held || fresh?.error?.message || 'You cannot change this order', false)
      return
    }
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
      newParty && !isManager
        ? `${KIND_LABEL[kind].one} saved. The new external organization is waiting for the Logistics Manager's approval`
        : `${KIND_LABEL[kind].one} ${draft.order_no} saved`,
    )
    closeDraft()
    setNewParty(null)
    load()
  }

  return {
    ...{ draft, setDraft, newParty, setNewParty, partyText, pickParty, closeDraft, startEdit, saveDraft },
    startNew: () => open(emptyDraft(), ''),
    setLine: (i: number, patch: Partial<Line>) =>
      setDraft(d => d && { ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }),
    addLine: () => setDraft(d => d && { ...d, lines: [...d.lines, nextLine(d.lines)] }),
    removeLine: (i: number) => setDraft(d => d && { ...d, lines: d.lines.filter((_, j) => j !== i) }),
    draftTotal: draftTotalOf(draft),
  }
}
