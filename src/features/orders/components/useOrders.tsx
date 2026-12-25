'use client'
// Everything the order screens share: whose orders, the filters, and the hooks for the list, the editor and the upload.
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useCompanyCols } from '@/features/master-data/companyColumns'
import { useToast } from '@/shared/ui/kit'
import { useOrderActions } from '../hooks/useOrderActions'
import { useOrderDraft } from '../hooks/useOrderDraft'
import { useOrderExport } from '../hooks/useOrderExport'
import { useOrderImport } from '../hooks/useOrderImport'
import { useOrderLinks, useOrderList } from '../hooks/useOrderList'
import { useOrderLock } from '../hooks/useOrderLock'
import { ownOrders, partyLabel, theirOrders, totalOf, type OrderFilter } from '../lib/orderRules'
import { KIND_LABEL, type OrderKind } from '../lib/ordersExcel'
import type { Opt } from '../lib/ordersShared'
import { useEntryMode } from '@/shared/ui/useEntryMode'
import { theirLabel, type SharedOrder } from './OrderLinks'
import { cellIn, num, sel, tag, td, th } from './orderStyles'

function useOrderFilter() {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<OrderFilter['status']>('')
  const [originFilter, setOriginFilter] = useState('')
  const [src, setSrc] = useState<OrderFilter['src']>('all')
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('q')
    if (v) setQ(v)
  }, [])
  return { q, setQ, status, setStatus, originFilter, setOriginFilter, src, setSrc }
}

export function useOrders({
  kind,
  canEdit,
  isManager,
  isPlatform,
  myCompany,
  companyName,
  companies,
  incoterms,
  uoms,
}: {
  kind: OrderKind
  canEdit: boolean
  isManager: boolean
  isPlatform: boolean
  myCompany: string
  companyName: string
  companies: { id: string; name: string; tax_id: string }[]
  incoterms: Opt[]
  uoms: Opt[]
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  // Platform admins pick the company they are working for; everyone else works in their own
  const [company, setCompany] = useState<string>(isPlatform ? '' : myCompany)
  const [headCols, reloadHead] = useCompanyCols(supabase, kind, company)
  const [lineCols, reloadLine] = useCompanyCols(supabase, kind + '_LINE', company)
  const [openRow, setOpenRow] = useState<string | null>(null)
  // the purchase order whose quantities are open
  const [quantitiesOf, setQuantitiesOf] = useState('')
  const [linking, setLinking] = useState<SharedOrder | null>(null)
  const [busy, setBusy] = useState(false)

  const scope = { supabase, kind, company, flash }
  const { orders, parties, loading, why, load } = useOrderList(scope)
  const { shared, links, loadLinks } = useOrderLinks(scope, myCompany)
  const filter = useOrderFilter()
  const f = { q: filter.q, status: filter.status, origin: filter.originFilter, src: filter.src }
  const shown = ownOrders(orders, f)

  const companyLabel = (id: string) => (id === myCompany ? companyName : companies.find(c => c.id === id)?.name || '')
  const editable = canEdit && !!company
  const bulk = isManager && !!company
  // Who opens an order first edits it; the others read it until that person is done
  const lock = useOrderLock(supabase, kind, company, editable)
  const L = KIND_LABEL[kind]
  return {
    ...{ kind, canEdit, isManager, isPlatform, companies, incoterms, uoms, supabase, flash, node, L },
    ...{ company, setCompany, headCols, reloadHead, lineCols, reloadLine, orders, parties, loading, why, load },
    ...{
      openRow,
      setOpenRow,
      busy,
      shared,
      linking,
      setLinking,
      quantitiesOf,
      setQuantitiesOf,
      loadLinks,
      companyLabel,
      totalOf,
    },
    ...{ shown, editable, lock, bulk, partyLabel, sel, cellIn, th, td, num, tag },
    ...filter,
    ...useOrderDraft({ ...scope, parties, headCols, lineCols, isManager, lock, load, setBusy }),
    ...useOrderActions({ ...scope, load, loadLinks, setBusy }),
    ...useOrderImport({ ...scope, bulk, load, parties, incoterms, uoms, setBusy }),
    ...useOrderExport({ kind, company, companyLabel, flash, incoterms, uoms, shown }),
    T: theirLabel(kind),
    shownShared: theirOrders(shared, f),
    linksOf: (orderId: string) => links.filter(k => k.order_id === orderId),
    entryMode: useEntryMode(company, kind, flash),
    pending: parties.filter(p => p.approval === 'pending'),
    temps: parties.filter(p => !p.verified && p.approval !== 'rejected'),
    approvedParties: parties.filter(p => p.approval !== 'rejected' && p.active),
  }
}
export type OrdersM = ReturnType<typeof useOrders>
