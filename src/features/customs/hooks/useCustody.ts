'use client'
import { useModulesOff } from '@/features/company/modulesOff'
import type { RpcName } from '@/infra/supabase/database.types'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg, useToast } from '@/shared/ui/kit'
import {
  changeCustody,
  cmpConsumptionGet,
  cmpHome,
  cmpIcdHome,
  cmpIcdReceive,
  exportConsumptionReverse,
} from '../data/customs'
import { type Home, type Row, type Tab, shownLots } from '../lib/custody'
import { useExport } from './useExport'
import { useWindow } from '@/shared/ui/useWindow'

const PICK_SUPPLIER = 'Pick the supplier from the list, or leave the field empty'

/** The import declarations: asked when their tab opens, and again after the custody changed. */
function useDeclarations(supabase: ReturnType<typeof createClient>, shown: boolean) {
  const [icd, setIcd] = useState<Home | null>(null)
  const [icdFailed, setIcdFailed] = useState('')
  const [old, setOld] = useState(true)
  const asked = useRef(0)
  const loadIcd = useCallback(async () => {
    const mine = ++asked.current
    setOld(false)
    setIcdFailed('')
    const { data, error } = await cmpIcdHome(supabase, { p_tenant: null })
    if (mine !== asked.current) return
    if (error) setIcdFailed(errMsg(error))
    else setIcd(recordOf<Home>(data))
  }, [supabase])
  useEffect(() => {
    if (shown && old) loadIcd()
  }, [shown, old, loadIcd])
  const icdIsOld = () => setOld(true)
  const icdIs = (answer: Home | null) => {
    asked.current++
    setOld(false)
    setIcdFailed('')
    setIcd(answer)
  }
  return { icd, icdFailed, loadIcd, icdIsOld, icdIs }
}

export function useCustody({ companyName }: { companyName: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [home, setHome] = useState<Home | null>(null)
  const [failed, setFailed] = useState('')
  const [chosen, setTab] = useState<Tab>('CUS')
  // without Customs there are no lots under custody: only what an export used and the origin of it (docs/adr/0127)
  const customs = !useModulesOff().includes('CST')
  const tab: Tab = customs || chosen === 'ORG' ? chosen : 'EXP'
  const [busy, setBusy] = useState(false)
  const site = useWindow<Row>()
  const lot = useWindow<Row>()
  const release = useWindow<Row>()
  const receive = useWindow<Row>()
  const [openOnly, setOpenOnly] = useState(true)
  const [q, setQ] = useState('')
  const [view, setView] = useState<Row | null>(null)
  const viewed = useRef(0)
  const { icdIsOld, icdIs, ...declarations } = useDeclarations(supabase, tab === 'ICD')

  const load = useCallback(async () => {
    setFailed('')
    const { data, error } = await cmpHome(supabase, { p_tenant: null })
    if (error) setFailed(errMsg(error))
    else setHome(recordOf<Home>(data))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  async function call(fn: RpcName, args: Record<string, unknown>, ok: string) {
    setBusy(true)
    const { data, error } = await changeCustody(supabase, fn, args)
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    if (data && typeof data === 'object' && 'custody' in data) setHome(recordOf<Home>(data))
    icdIsOld()
    flash(ok)
    return true
  }

  /** A typed name that was not picked would be saved as an opening balance, without a supplier. */
  const refused = (problem: string) => {
    if (problem) flash(problem, false)
    return !!problem
  }
  const supplierOpen = (r: Row | null) => (r?.partner_name?.trim() && !r.partner_uid ? PICK_SUPPLIER : '')
  const saveLot = async (row: Row | null) => !refused(supplierOpen(row)) && call('fn_cmp_lot_save', { p: row }, 'Saved')

  async function receiveIcd(recv: Row | null) {
    if (!recv || refused(recv.site_code ? supplierOpen(recv) : 'Pick the site')) return false
    setBusy(true)
    const { data, error } = await cmpIcdReceive(supabase, {
      p_tenant: null,
      p_declaration_id: recv.declaration_id as string,
      p_site_code: recv.site_code as string,
      p_partner_uid: recv.partner_uid || null,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    icdIs(recordOf<Home>(data))
    flash('Saved')
    load()
    return true
  }

  const custodyChanged = () => {
    load()
    icdIsOld()
  }
  const exp = useExport({ supabase, flash, setBusy, saved: custodyChanged })

  async function openView(id: number) {
    const mine = ++viewed.current // only the export clicked last opens
    const { data, error } = await cmpConsumptionGet(supabase, { p_tenant: null, p_consumption_id: id })
    if (mine !== viewed.current) return
    if (error) flash(errMsg(error), false)
    else setView(recordOf<Row>(data))
  }
  async function reverse(id: number) {
    if (!window.confirm('Reverse this export consumption? The custody comes back to the lots.')) return
    setBusy(true)
    const { error } = await exportConsumptionReverse(supabase, { p_tenant: null, p_consumption_id: id })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash('REVERSED')
    setView(v => (Number(v?.consumption_id) === id ? null : v))
    custodyChanged()
  }

  const homeV: Home = home || {}
  const sites: Row[] = homeV.sites || []
  const rules: Row[] = homeV.loss_rules || []
  return {
    companyName,
    supabase,
    flash,
    node,
    home,
    homeV,
    failed,
    load,
    ...{ tab, setTab, customs },
    busy,
    site,
    lot,
    release,
    receive,
    receiveIcd,
    saveLot,
    openOnly,
    setOpenOnly,
    q,
    setQ,
    exp,
    view,
    setView,
    openView,
    reverse,
    ...declarations,
    call,
    canEdit: !!homeV.can_edit,
    schemes: homeV.schemes || [],
    sites,
    custodySites: sites.filter(s => s.customs_regime !== 'DOMESTIC'),
    custody: shownLots(homeV.custody || [], openOnly, q),
    alerts: homeV.alerts || [],
    rule: (scheme: string, subject: string) => rules.find(r => r.scheme_code === scheme && r.subject === subject),
  }
}
export type CustodyM = ReturnType<typeof useCustody>
