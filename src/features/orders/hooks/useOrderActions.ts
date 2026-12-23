'use client'
// What a person can do in the order lists: links, cancel and reopen, and the external organizations that wait.
import { useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import type { LinkInfo } from '../components/OrderLinks'
import { rejectLink as rejectLinkRpc, unlinkOrder } from '../data/links'
import { decideStakeholder, setOrderCancelled, verifyStakeholder } from '../data/orders'
import type { OrderKind } from '../lib/ordersExcel'
import type { Order, Party } from '../lib/ordersShared'
import type { Flash } from './useOrderList'

export function useOrderActions({
  supabase,
  kind,
  company,
  flash,
  load,
  loadLinks,
  setBusy,
}: {
  supabase: Db
  kind: OrderKind
  company: string
  flash: Flash
  load: () => void
  loadLinks: () => void
  setBusy: (busy: boolean) => void
}) {
  const [rejecting, setRejecting] = useState<{ k: LinkInfo; note: string } | null>(null)
  const [verify, setVerify] = useState<Record<string, { tax: string; country: string }>>({})

  /** Runs one change; true when it is saved, otherwise the reason is shown. */
  async function run(change: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true)
    const { error } = await change
    setBusy(false)
    if (error) flash(error.message, false)
    return !error
  }

  async function unlink(id: string) {
    if (!(await run(unlinkOrder(supabase, id)))) return
    flash('Link removed')
    loadLinks()
  }
  async function confirmReject() {
    if (!rejecting) return
    const { k, note } = rejecting
    if (!(await run(rejectLinkRpc(supabase, { p_link: k.id, p_note: note })))) return
    flash(`${k.company} will see that the link was rejected`)
    setRejecting(null)
    loadLinks()
  }
  async function cancelOrder(o: Order, cancel: boolean) {
    if (!(await run(setOrderCancelled(supabase, { p_kind: kind, p_id: o.id, p_cancel: cancel })))) return
    flash(cancel ? `${o.order_no} cancelled` : `${o.order_no} reopened`)
    load()
  }
  async function decide(p: Party, approve: boolean) {
    const args = { p_stakeholder: p.id, p_approve: approve, p_note: null, p_company: company }
    if (!(await run(decideStakeholder(supabase, args)))) return
    flash(approve ? `${p.name} approved` : `${p.name} rejected`)
    load()
  }
  async function verifyParty(p: Party) {
    const v = verify[p.id] || { tax: '', country: p.country_code }
    if (!v.tax.trim()) {
      flash('Type the real tax ID', false)
      return
    }
    setBusy(true)
    const { data, error } = await verifyStakeholder(supabase, {
      p_stakeholder: p.id,
      p_tax_id: v.tax,
      p_name: null,
      p_country: v.country || p.country_code,
      p_company: company,
    })
    setBusy(false)
    if (error) {
      flash(error.message, false)
      return
    }
    flash(
      data?.merged
        ? `${p.name} matched an existing external organization with that tax ID; its orders were moved there`
        : `${p.name} verified`,
    )
    setVerify(s => {
      const n = { ...s }
      delete n[p.id]
      return n
    })
    load()
  }

  return {
    ...{ rejecting, setRejecting, verify, setVerify, unlink, confirmReject, cancelOrder, decide, verifyParty },
    rejectLink: (k: LinkInfo) => setRejecting({ k, note: '' }),
  }
}
