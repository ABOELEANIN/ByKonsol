'use client'
// The shipments that the open e-mail conversation is linked to.
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { Db } from '@/infra/supabase/types'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import { emailLinkShipments, emailUnlinkShipment } from '../data/messaging'
import { recentShipments, shipmentRefs, threadShipmentLinks } from '../data/reads'
import { shipmentName, type ShipLink, type Thread } from '../lib/inbox'
import type { Toast } from './useInboxThreads'

type Found = { id: string; reference: string | null; module_code: string | null; counterparty_name: string | null }
/** found: null as long as there is no answer; `why` says that it could not be read */
type ShipPick = { q: string; found: Found[] | null; why?: string }

export function useInboxShipments({
  supabase,
  toast,
  open,
  setLinked,
}: {
  supabase: Db
  toast: Toast
  open: Thread | null
  setLinked: Dispatch<SetStateAction<Set<string>>>
}) {
  const [shipLinks, setShipLinks] = useState<ShipLink[]>([])
  const [shipPick, setShipPick] = useState<ShipPick | null>(null)
  const wanted = useRef('')
  const search = useLatest()

  const loadShipLinks = useCallback(
    async (threadId: string) => {
      wanted.current = threadId
      const links = await threadShipmentLinks(supabase, threadId)
      const ls = (links.data || []) as {
        id: string
        shipment_id: string
        linked_by_agent_id: string | null
        via_link_id: string | null
      }[]
      const ships = ls.length
        ? await shipmentRefs(
            supabase,
            ls.map(l => l.shipment_id),
          )
        : { data: [], error: null }
      if (wanted.current !== threadId) return // another e-mail was opened meanwhile
      const why = unread(links, ships)
      if (why) return toast(why, 'error')
      const rm = new Map((ships.data || []).map(r => [r.id, shipmentName(r)]))
      setShipLinks(ls.map(l => ({ ...l, reference: rm.get(l.shipment_id) || 'Shipment' })))
    },
    [supabase, toast],
  )
  /** For an e-mail that is being opened: no links and no search yet. */
  const showShipments = (threadId: string) => {
    setShipLinks([])
    setShipPick(null)
    loadShipLinks(threadId)
  }

  useEffect(() => {
    const newest = search() // an earlier word may be answered last
    if (!shipPick) return
    const h = setTimeout(async () => {
      let qq = recentShipments(supabase)
      const v = shipPick.q.trim().replace(/[%,()]/g, ' ')
      if (v) qq = qq.or(`reference.ilike.%${v}%,counterparty_name.ilike.%${v}%`)
      const answer = await qq
      if (!newest()) return
      const found = answer.error ? null : ((answer.data || []) as Found[])
      setShipPick(p => p && { ...p, found, why: unread(answer) })
    }, 250)
    return () => clearTimeout(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- searches only when the typed text changes, not when the answer arrives
  }, [shipPick?.q, supabase])
  const linkShipment = async (shipmentId: string) => {
    if (!open) return
    const { error } = await emailLinkShipments(supabase, { p_thread: open.id, p_shipments: [shipmentId] })
    if (error) {
      toast(errMsg(error), 'error')
      return
    }
    if (wanted.current === open.id) loadShipLinks(open.id) // not under another e-mail that was opened meanwhile
    setLinked(s => new Set(s).add(open.id))
    toast('Linked. Every earlier and later email of this conversation is linked too')
  }
  const unlinkShipment = async (id: string) => {
    if (!open) return
    const sl = shipLinks.find(l => l.id === id)
    if (!sl) return
    const { error, data: n } = await emailUnlinkShipment(supabase, {
      p_thread: open.id,
      p_shipment: sl.shipment_id,
    })
    if (error || !n) {
      toast(error ? errMsg(error) : 'Only the person who linked it, or an admin, can unlink this', 'error')
      return
    }
    toast('Unlinked from the whole conversation')
    const left = shipLinks.filter(l => l.shipment_id !== sl.shipment_id)
    if (wanted.current === open.id) setShipLinks(left)
    if (!left.length)
      setLinked(s => {
        const n = new Set(s)
        n.delete(open.id)
        return n
      })
  }

  return { shipLinks, shipPick, setShipPick, showShipments, linkShipment, unlinkShipment }
}
