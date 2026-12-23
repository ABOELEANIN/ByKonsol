'use client'
import type { RpcName } from '@/infra/supabase/database.types'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { callRpc } from '../../data/customs'
import {
  cmpConsumptionGet,
  cmpHome,
  cmpIcdHome,
  cmpIcdReceive,
  exportConsumptionBuild,
  exportConsumptionReverse,
} from '../../data/customs'
import { C, errMsg, mono, useToast } from '@/shared/ui/kit'
import { recordOf } from '@/shared/lib/answers'
import { Row, Home, ExForm, Tab, today, pickMap } from './custody-shared'

export function useCustody({ companyName }: { companyName: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [home, setHome] = useState<Home | null>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab>('CUS')
  const [busy, setBusy] = useState(false)
  const [site, setSite] = useState<Row | null>(null)
  const [lot, setLot] = useState<Row | null>(null)
  const [rel, setRel] = useState<Row | null>(null)
  const [openOnly, setOpenOnly] = useState(true)
  const [q, setQ] = useState('')
  // export consumption
  const [ex, setEx] = useState<ExForm>({
    item_code: '',
    qty: '',
    as_of: today(),
    schemes: [],
    choices: '',
    batch_qty: '',
    output_lot: '',
    pick: '',
  })
  const [res, setRes] = useState<Row | null>(null)
  const [view, setView] = useState<Row | null>(null)
  const [orgSeen, setOrgSeen] = useState(false)
  const [icd, setIcd] = useState<Home | null>(null)
  const [recv, setRecv] = useState<Row | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await cmpHome(supabase, { p_tenant: null })
    if (error) {
      setErr(errMsg(error))
      return
    }
    setErr('')
    setHome(recordOf<Home>(data))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (tab === 'ORG') setOrgSeen(true)
  }, [tab])
  useEffect(() => {
    if (tab === 'ICD' && !icd) loadIcd()
  }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps -- loads when the tab opens for the first time; later changes set the answer themselves

  async function call(fn: RpcName, args: Record<string, unknown>, ok: string) {
    setBusy(true)
    const { data, error } = await callRpc(supabase, fn, { p_tenant: null, ...args })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    if (data && typeof data === 'object' && 'custody' in data) setHome(recordOf<Home>(data))
    flash(ok)
    return true
  }

  const homeV: Home = home || {}

  const canEdit = !!homeV.can_edit
  const schemes: Row[] = homeV.schemes || []
  const sites: Row[] = homeV.sites || []
  const custodySites = sites.filter(s => s.customs_regime !== 'DOMESTIC')
  const custody: Row[] = (homeV.custody || []).filter(
    (b: Row) =>
      (!openOnly || Number(b.balance_qty) > 0) &&
      (!q ||
        `${b.item_code} ${b.lot_no} ${b.description || ''} ${b.declaration_ref || ''}`
          .toLowerCase()
          .includes(q.toLowerCase())),
  )
  const alerts: Row[] = homeV.alerts || []
  const rules: Row[] = homeV.loss_rules || []
  const rule = (s: string, subj: string) => rules.find(r => r.scheme_code === s && r.subject === subj)

  const tabBtn = (k: Tab, label: string, n?: number) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      style={{
        background: 'none',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? C.orange : 'transparent'}`,
        padding: '6px 10px',
        color: tab === k ? C.text : C.muted,
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
      }}
    >
      {label}
      {n !== undefined ? ` (${n})` : ''}
    </button>
  )
  async function loadIcd() {
    const { data, error } = await cmpIcdHome(supabase, { p_tenant: null })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setIcd(recordOf<Home>(data))
  }
  async function receiveIcd() {
    if (!recv?.site_code) {
      flash('Pick the site', false)
      return
    }
    setBusy(true)
    const { data, error } = await cmpIcdReceive(supabase, {
      p_tenant: null,
      p_declaration_id: recv.declaration_id as string,
      p_site_code: recv.site_code,
      p_partner_uid: recv.partner_uid || null,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setIcd(recordOf<Home>(data))
    setRecv(null)
    flash('Saved')
    load()
  }

  async function build(commit: boolean) {
    if (!ex.item_code || !(Number(ex.qty) > 0)) {
      flash('Pick the exported item and a quantity', false)
      return
    }
    const choices: Record<string, string> = {}
    for (const part of String(ex.choices || '').split(/[,;\n]/)) {
      const [k, ...v] = part.split('=')
      if (k && k.trim() && v.length) choices[k.trim().toUpperCase()] = v.join('=').trim()
    }
    setBusy(true)
    const { data, error } = await exportConsumptionBuild(supabase, {
      p_tenant: null,
      p_item: ex.item_code,
      p_qty: Number(ex.qty),
      p_choices: choices,
      p_as_of: ex.as_of || today(),
      p_schemes: ex.schemes,
      p_batch_qty: ex.batch_qty ? Number(ex.batch_qty) : null,
      p_declaration_line_id: null,
      p_output_lot: ex.output_lot || null,
      p_commit: commit,
      p_lot_first: pickMap(ex.pick),
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setRes(recordOf<Row>(data))
    if (commit) {
      flash('Saved. Custody written off.')
      load()
      setIcd(null)
    }
  }
  async function openView(id: number) {
    const { data, error } = await cmpConsumptionGet(supabase, { p_tenant: null, p_consumption_id: id })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setView(recordOf<Row>(data))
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
    setView(null)
    load()
  }

  return {
    err,
    companyName,
    supabase,
    flash,
    node,
    home,
    homeV,
    tab,
    busy,
    site,
    setSite,
    lot,
    setLot,
    rel,
    setRel,
    openOnly,
    setOpenOnly,
    q,
    setQ,
    ex,
    setEx,
    res,
    setRes,
    view,
    setView,
    orgSeen,
    icd,
    recv,
    setRecv,
    call,
    canEdit,
    schemes,
    sites,
    custodySites,
    custody,
    alerts,
    rule,
    tabBtn,
    receiveIcd,
    build,
    openView,
    reverse,
  }
}
export type CustodyM = ReturnType<typeof useCustody>
