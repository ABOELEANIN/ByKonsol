'use client'
// CUSTODY & DUTY RECOVERY (20 Dec 2026). Tabs: CUSTODY (sites, imported lots, balance, deadlines, releases),
// LOSS RULES (how each scheme treats each loss class / line role), EXPORT CONSUMPTION (preview, freeze, reverse).
// RPCs: fn_cmp_home, fn_cmp_site_save, fn_cmp_lot_save, fn_cmp_partner_search, fn_cmp_loss_rule_save, fn_cmp_release_save,
// fn_cmp_release_reverse, fn_cmp_consumption_get, fn_export_consumption_build, fn_export_consumption_reverse, fn_bom_item_search,
// fn_cmp_origin_meta, fn_cmp_origin_check (ORIGIN tab: certificate of origin check on a saved export consumption).
// 21 Dec: ICD tab (fn_cmp_icd_home, fn_cmp_icd_receive: lot = import declaration line), hand-picked ICDs on export
// (p_lot_first), per-item what-if origin check (fn_cmp_origin_item_check).
import type { RpcName } from '@/lib/supabase/database.types'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  Badge,
  Btn,
  C,
  Drawer,
  Empty,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  Td,
  Th,
  errMsg,
  exo,
  mono,
  useToast,
} from '@/components/ui/kit'

type Any = any
type Opt = { value: string; label: string }
type Tab = 'CUS' | 'ICD' | 'LOSS' | 'EXP' | 'ORG'
const REGIMES: Opt[] = [
  { value: 'TEMPORARY_ADMISSION', label: 'TEMPORARY ADMISSION' },
  { value: 'DRAWBACK', label: 'DRAWBACK' },
  { value: 'FREE_ZONE', label: 'FREE ZONE' },
  { value: 'ECONOMIC_ZONE', label: 'ECONOMIC ZONE' },
  { value: 'BONDED', label: 'BONDED' },
  { value: 'QIZ', label: 'QIZ' },
  { value: 'DOMESTIC', label: 'DOMESTIC' },
]
const BASIS: Opt[] = [
  { value: 'CERTIFICATE', label: 'CERTIFICATE OF ORIGIN' },
  { value: 'SUPPLIER_DECLARATION', label: 'SUPPLIER DECLARATION' },
  { value: 'UNKNOWN', label: 'UNKNOWN' },
]
const REASONS: Opt[] = [
  { value: 'LOCAL_USE_DUTY_PAID', label: 'LOCAL USE, DUTY PAID' },
  { value: 'DESTROYED', label: 'DESTROYED UNDER CUSTOMS SUPERVISION' },
  { value: 'RE_EXPORTED_AS_IS', label: 'RE-EXPORTED AS IS' },
  { value: 'OTHER', label: 'OTHER' },
]
const SUBJECTS = ['EVAPORATE', 'NON_SALEABLE', 'REUSABLE', 'SALEABLE', 'SCRAP', 'BY_PRODUCT', 'CO_PRODUCT']
const SUBJECT_LABEL: Record<string, string> = {
  EVAPORATE: 'EVAPORATION LOSS',
  NON_SALEABLE: 'NON-SALEABLE LOSS',
  REUSABLE: 'REUSABLE LOSS',
  SALEABLE: 'SALEABLE LOSS',
  SCRAP: 'SCRAP LINE',
  BY_PRODUCT: 'BY-PRODUCT LINE',
  CO_PRODUCT: 'CO-PRODUCT LINE',
}
const TREATMENTS: Opt[] = [
  { value: 'WRITE_OFF', label: 'WRITE OFF' },
  { value: 'DUTY_PAYABLE', label: 'DUTY PAYABLE' },
  { value: 'DEDUCT', label: 'DEDUCT' },
  { value: 'IGNORE', label: 'IGNORE' },
]
const TR_LABEL: Record<string, string> = {
  CONSUMED: 'CONSUMED',
  WRITE_OFF: 'WRITE OFF',
  DUTY_PAYABLE: 'DUTY PAYABLE',
  DEDUCT: 'DEDUCT',
  IGNORE: 'IGNORE',
  UNSET: 'NOT SET',
}
const TR_COLOR: Record<string, string> = {
  CONSUMED: '#38BDF8',
  WRITE_OFF: '#22C55E',
  DUTY_PAYABLE: '#EF4444',
  DEDUCT: '#FBBF24',
  IGNORE: '#94A3B8',
  UNSET: '#A855F7',
}
const LEVEL_COLOR: Record<string, string> = { OVERDUE: '#EF4444', URGENT: '#F97316', SOON: '#FBBF24' }
const LEVEL_LABEL: Record<string, string> = { OVERDUE: 'OVERDUE', URGENT: 'DUE IN 30 DAYS', SOON: 'DUE IN 60 DAYS' }
const qty = (n: Any) =>
  n === null || n === undefined || n === ''
    ? ''
    : (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })
const dt = (s: Any) => (s ? String(s).slice(0, 10) : '')
const today = () => new Date().toISOString().slice(0, 10)
const regimeLabel = (v: string) => REGIMES.find(r => r.value === v)?.label || v
const DECL_REGIME: Record<string, string> = {
  HOME_USE: 'DUTY PAID',
  TEMP_ADMISSION: 'TEMPORARY ADMISSION',
  FREE_ZONE: 'FREE ZONE',
  DRAWBACK: 'DRAWBACK',
  QIZ: 'QIZ',
  TRANSIT: 'TRANSIT',
  RE_EXPORT: 'RE-EXPORT',
  EXPORT: 'EXPORT',
}
function pickMap(t: string) {
  const m: Record<string, string[]> = {}
  for (const part of String(t || '').split(';')) {
    const [k, ...v] = part.split('=')
    if (k && k.trim() && v.length)
      m[k.trim().toUpperCase()] = v
        .join('=')
        .split(/[,\s]+/)
        .map(x => x.trim().toUpperCase())
        .filter(Boolean)
  }
  return Object.keys(m).length ? m : null
}

function nameOf(row: Any) {
  if (typeof document === 'undefined') return row?.description || ''
  const lang = (document.documentElement.lang || 'en').toLowerCase()
  const n = row?.names || {}
  return n[lang] || n[lang.split('-')[0]] || (lang.startsWith('zh') ? n['zh-CN'] : '') || row?.description || ''
}

function Search({
  rpc,
  supabase,
  value,
  onPick,
  placeholder,
  render,
  keyOf,
  disabled,
}: {
  rpc: string
  supabase: Any
  value: string
  onPick: (h: Any) => void
  placeholder?: string
  render: (h: Any) => string
  keyOf: (h: Any) => string
  disabled?: boolean
}) {
  const [q, setQ] = useState(value || '')
  const [hits, setHits] = useState<Any[]>([])
  const [show, setShow] = useState(false)
  useEffect(() => {
    setQ(value || '')
  }, [value])
  useEffect(() => {
    if (!show || q.trim().length < 2) {
      setHits([])
      return
    }
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc(rpc, { p_tenant: null, p_q: q.trim(), p_limit: 15 })
      setHits(Array.isArray(data) ? data : [])
    }, 250)
    return () => clearTimeout(t)
  }, [q, show, supabase, rpc])
  return (
    <div style={{ position: 'relative' }}>
      <Input
        value={q}
        placeholder={placeholder}
        onChange={e => {
          setQ(e.target.value)
          setShow(true)
        }}
        onFocus={() => setShow(true)}
        onBlur={() => setTimeout(() => setShow(false), 200)}
        style={disabled ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
      />
      {show && hits.length > 0 && (
        <div
          style={{
            position: 'absolute',
            zIndex: 30,
            left: 0,
            right: 0,
            top: '100%',
            marginTop: 2,
            background: C.bg,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            maxHeight: 260,
            overflowY: 'auto',
          }}
        >
          {hits.map(h => (
            <div
              key={keyOf(h)}
              onMouseDown={() => {
                onPick(h)
                setQ(keyOf(h))
                setShow(false)
              }}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                fontFamily: exo,
                fontSize: 12,
                color: C.text,
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              {render(h)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function CustodyClient({ companyName }: { companyName: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [home, setHome] = useState<Any>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab>('CUS')
  const [busy, setBusy] = useState(false)
  const [site, setSite] = useState<Any>(null)
  const [lot, setLot] = useState<Any>(null)
  const [rel, setRel] = useState<Any>(null)
  const [openOnly, setOpenOnly] = useState(true)
  const [q, setQ] = useState('')
  // export consumption
  const [ex, setEx] = useState<Any>({
    item_code: '',
    qty: '',
    as_of: today(),
    schemes: [] as string[],
    choices: '',
    batch_qty: '',
    output_lot: '',
    pick: '',
  })
  const [res, setRes] = useState<Any>(null)
  const [view, setView] = useState<Any>(null)
  const [om, setOm] = useState<Any>(null)
  const [oc, setOc] = useState<Any>({ consumption_id: '', scheme_code: '', ex_works: '', reference: '' })
  const [ores, setOres] = useState<Any>(null)
  const [icd, setIcd] = useState<Any>(null)
  const [recv, setRecv] = useState<Any>(null)
  const [omode, setOmode] = useState<'ITEM' | 'EXP'>('ITEM')
  const [ic, setIc] = useState<Any>({
    item_code: '',
    qty: '1',
    scheme_code: '',
    ex_works: '',
    as_of: today(),
    pick: '',
  })
  const [ires, setIres] = useState<Any>(null)
  const [isel, setIsel] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('fn_cmp_home', { p_tenant: null })
    if (error) {
      setErr(errMsg(error))
      return
    }
    setErr('')
    setHome(data)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (tab === 'ORG' && !om) loadOrigin()
  }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (tab === 'ICD' && !icd) loadIcd()
  }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps

  async function call(fn: RpcName, args: Any, ok: string) {
    setBusy(true)
    const { data, error } = await supabase.rpc(fn, { p_tenant: null, ...args })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    if (data && typeof data === 'object' && 'custody' in data) setHome(data)
    flash(ok)
    return true
  }

  if (err)
    return (
      <div
        style={{
          padding: '48px 32px',
          fontFamily: "'Poppins',sans-serif",
          color: 'var(--byk-sub)',
          fontSize: 15,
          maxWidth: 620,
          lineHeight: 1.6,
        }}
      >
        {err}
        {node}
      </div>
    )
  if (!home)
    return (
      <div style={{ padding: '24px 32px' }}>
        <Panel>
          <Empty>LOADING…</Empty>
        </Panel>
        {node}
      </div>
    )

  const canEdit = !!home.can_edit
  const schemes: Any[] = home.schemes || []
  const sites: Any[] = home.sites || []
  const custodySites = sites.filter(s => s.customs_regime !== 'DOMESTIC')
  const custody: Any[] = (home.custody || []).filter(
    (b: Any) =>
      (!openOnly || Number(b.balance_qty) > 0) &&
      (!q ||
        `${b.item_code} ${b.lot_no} ${b.description || ''} ${b.declaration_ref || ''}`
          .toLowerCase()
          .includes(q.toLowerCase())),
  )
  const alerts: Any[] = home.alerts || []
  const rules: Any[] = home.loss_rules || []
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
  const numTd = { fontFamily: mono, fontSize: 12, textAlign: 'right' as const }
  const monoTd = { fontFamily: mono, fontSize: 12 }
  const note = (t: string) => (
    <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, lineHeight: 1.6, margin: '6px 0' }}>{t}</div>
  )
  const tr = (t: Any) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {Object.entries(t || {}).map(([k, v]) => (
        <Badge key={k} color={TR_COLOR[k] || C.muted}>{`${TR_LABEL[k] || k} ${qty(v)}`}</Badge>
      ))}
    </div>
  )

  async function loadOrigin() {
    const { data, error } = await supabase.rpc('fn_cmp_origin_meta', { p_tenant: null })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setOm(data)
  }
  async function loadIcd() {
    const { data, error } = await supabase.rpc('fn_cmp_icd_home', { p_tenant: null })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setIcd(data)
  }
  async function receiveIcd() {
    if (!recv?.site_code) {
      flash('Pick the site', false)
      return
    }
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_cmp_icd_receive', {
      p_tenant: null,
      p_declaration_id: recv.declaration_id,
      p_site_code: recv.site_code,
      p_partner_uid: recv.partner_uid || null,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setIcd(data)
    setRecv(null)
    flash('Saved')
    load()
  }
  async function checkItem() {
    if (!ic.item_code || !(Number(ic.qty) > 0)) {
      flash('Pick the exported item and a quantity', false)
      return
    }
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_cmp_origin_item_check', {
      p_tenant: null,
      p_item: ic.item_code,
      p_qty: Number(ic.qty),
      p_scheme: ic.scheme_code || null,
      p_ex_works: ic.ex_works === '' ? null : Number(ic.ex_works),
      p_as_of: ic.as_of || today(),
      p_choices: {},
      p_lot_first: pickMap(ic.pick),
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setIres(data)
    const first = (data?.schemes || []).find((x: Any) => x.qualifies !== null) || (data?.schemes || [])[0]
    setIsel(first ? first.scheme_code : '')
  }
  async function checkOrigin(save: boolean) {
    if (!oc.consumption_id || !oc.scheme_code) {
      flash('Pick an export and an agreement', false)
      return
    }
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_cmp_origin_check', {
      p_tenant: null,
      p_consumption_id: Number(oc.consumption_id),
      p_scheme: oc.scheme_code,
      p_ex_works: oc.ex_works === '' ? null : Number(oc.ex_works),
      p_save: save,
      p_reference: oc.reference || null,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setOres(data)
    if (save) {
      flash('Saved')
      loadOrigin()
    }
  }

  async function build(commit: boolean) {
    if (!ex.item_code || !(Number(ex.qty) > 0)) {
      flash('Pick the exported item and a quantity', false)
      return
    }
    const choices: Any = {}
    for (const part of String(ex.choices || '').split(/[,;\n]/)) {
      const [k, ...v] = part.split('=')
      if (k && k.trim() && v.length) choices[k.trim().toUpperCase()] = v.join('=').trim()
    }
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_export_consumption_build', {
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
    setRes(data)
    if (commit) {
      flash('Saved. Custody written off.')
      load()
      setIcd(null)
    }
  }
  async function openView(id: number) {
    const { data, error } = await supabase.rpc('fn_cmp_consumption_get', { p_tenant: null, p_consumption_id: id })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setView(data)
  }
  async function reverse(id: number) {
    if (!window.confirm('Reverse this export consumption? The custody comes back to the lots.')) return
    setBusy(true)
    const { error } = await supabase.rpc('fn_export_consumption_reverse', { p_tenant: null, p_consumption_id: id })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash('REVERSED')
    setView(null)
    load()
  }

  const rulesTable = (rows: Any[]) => (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {['RULE SET', 'RULE', 'GROUP', 'LIMIT', 'ACTUAL', 'RESULT'].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(rows || []).map((r: Any, i: number) => (
            <tr key={i}>
              <Td style={monoTd}>{r.rule_set === '*' ? 'ALL' : r.rule_set}</Td>
              <Td style={monoTd}>
                {r.rule_code === 'MADE_IN_REGIME' ? 'MADE IN REGIME' : r.rule_code}
                {r.provisional ? (
                  <>
                    {' '}
                    <Badge color="#A855F7">PROVISIONAL</Badge>
                  </>
                ) : null}
              </Td>
              <Td style={monoTd}>{r.group_code || ''}</Td>
              <Td style={numTd}>
                {r.threshold === null || r.threshold === undefined ? (
                  ''
                ) : (
                  <>
                    <span>{r.measure === 'MIN_PCT' ? 'AT LEAST' : 'AT MOST'}</span> {qty(r.threshold)}%
                  </>
                )}
              </Td>
              <Td style={numTd}>
                {r.actual_pct === null || r.actual_pct === undefined ? '' : `${qty(r.actual_pct)}%`}
              </Td>
              <Td>
                <Badge color={r.passed ? '#22C55E' : '#EF4444'}>{r.passed ? 'PASSED' : 'FAILED'}</Badge>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
  const contentTable = (rows: Any[]) => (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {['GROUP', 'VALUE', 'SHARE'].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(rows || []).map((c: Any, i: number) => (
            <tr key={i}>
              <Td style={monoTd}>{c.group_code}</Td>
              <Td style={numTd}>{qty(c.value)}</Td>
              <Td style={numTd}>{c.pct === null ? '' : `${qty(c.pct)}%`}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
  const linesTable = (lines: Any[], withTreatment: boolean) => (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {[
              '#',
              'LEVEL',
              'ITEM',
              'ROLE',
              'NET',
              'LOSSES',
              'GROSS',
              'UNIT',
              'KG',
              ...(withTreatment ? ['TREATMENT'] : []),
            ].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((l: Any) => (
            <tr key={l.line_no}>
              <Td style={monoTd}>{l.line_no}</Td>
              <Td style={monoTd}>
                {'· '.repeat(Math.max(0, (l.depth || 1) - 1))}
                {l.depth}
              </Td>
              <Td>
                <div style={monoTd}>{l.item_code}</div>
                <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{nameOf(l)}</div>
              </Td>
              <Td>
                <Badge color={l.line_role === 'INPUT' ? C.blue : C.orange}>{l.line_role}</Badge>
                {l.leaf === false && (
                  <span style={{ fontFamily: exo, fontSize: 11, color: C.faint }}> SUB-ASSEMBLY</span>
                )}
              </Td>
              <Td style={numTd}>{qty(l.net_qty)}</Td>
              <Td style={{ fontFamily: exo, fontSize: 11 }}>
                {(l.losses || [])
                  .map((x: Any) => `${SUBJECT_LABEL[x.loss_class] || x.loss_class} ${qty(x.loss_pct)}% = ${qty(x.qty)}`)
                  .join(' · ')}
              </Td>
              <Td style={numTd}>{qty(l.gross_qty)}</Td>
              <Td style={monoTd}>{l.uom}</Td>
              <Td style={numTd}>{qty(l.qty_kg)}</Td>
              {withTreatment && <Td>{tr(l.treatment)}</Td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
  const allocTable = (rows: Any[]) =>
    rows.length === 0 ? (
      note('No lot under customs custody was used.')
    ) : (
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['LINE', 'ITEM', 'LOT', 'QTY', 'REGIME', 'ORIGIN', 'DEADLINE'].map(h => (
                <Th key={h}>{h}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((a: Any, i: number) => (
              <tr key={i}>
                <Td style={monoTd}>{a.line_no}</Td>
                <Td style={monoTd}>{a.item_code}</Td>
                <Td style={monoTd}>{a.lot_no}</Td>
                <Td style={numTd}>{qty(a.qty)}</Td>
                <Td>{regimeLabel(a.customs_regime)}</Td>
                <Td style={monoTd}>{a.origin_country || ''}</Td>
                <Td>{dt(a.deadline)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={(companyName || '').toUpperCase()}
        title="CUSTODY & DUTY RECOVERY"
        sub="IMPORTED MATERIAL UNDER CUSTOMS CUSTODY, LOSS RULES AND EXPORT CONSUMPTION"
        right={
          tab === 'CUS' && canEdit ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn variant="ghost" onClick={() => setSite({ customs_regime: 'TEMPORARY_ADMISSION', _new: true })}>
                + NEW SITE
              </Btn>
              <Btn
                onClick={() => {
                  if (!custodySites.length) {
                    flash('Add a customs site first', false)
                    return
                  }
                  setLot({
                    site_code: custodySites[0].site_code,
                    received_on: today(),
                    origin_basis: 'SUPPLIER_DECLARATION',
                  })
                }}
              >
                + NEW IMPORTED LOT
              </Btn>
            </div>
          ) : undefined
        }
      />

      {alerts.length > 0 && (
        <Panel>
          <div style={{ padding: 12 }}>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 8 }}>DEADLINE ALERTS</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {alerts.map((a: Any, i: number) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    gap: 10,
                    alignItems: 'center',
                    fontFamily: exo,
                    fontSize: 13,
                    color: C.text,
                  }}
                >
                  <Badge color={LEVEL_COLOR[a.level]}>{LEVEL_LABEL[a.level]}</Badge>
                  <span style={monoTd}>
                    {a.item_code} / {a.lot_no}
                  </span>
                  <span>{nameOf(a)}</span>
                  <span style={{ marginLeft: 'auto', ...monoTd }}>
                    {qty(a.balance_qty)} {a.uom} · {dt(a.deadline)} · {a.scheme_code}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Panel>
      )}

      <Panel>
        <div style={{ padding: 12, borderBottom: `1px solid ${C.border}`, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {tabBtn('CUS', 'CUSTODY', (home.custody || []).length)}
          {tabBtn('ICD', 'IMPORT DECLARATIONS (ICD)')}
          {tabBtn('LOSS', 'LOSS RULES')}
          {tabBtn('EXP', 'EXPORT CONSUMPTION', (home.consumptions || []).length)}
          {tabBtn('ORG', 'ORIGIN')}
        </div>

        {tab === 'CUS' && (
          <div style={{ padding: 12 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
              <div style={{ width: 280 }}>
                <Input value={q} placeholder="Search item, lot or declaration" onChange={e => setQ(e.target.value)} />
              </div>
              <label
                style={{
                  fontFamily: exo,
                  fontSize: 12,
                  color: C.muted,
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  cursor: 'pointer',
                }}
              >
                <input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} /> ONLY LOTS
                WITH A BALANCE
              </label>
            </div>
            {custody.length === 0 ? (
              <Empty>NO IMPORTED LOTS UNDER CUSTODY</Empty>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {[
                        'ITEM',
                        'LOT',
                        'SITE',
                        'REGIME',
                        'ORIGIN',
                        'DECLARATION',
                        'RECEIVED',
                        'USED IN EXPORTS',
                        'RELEASED',
                        'BALANCE',
                        'UNIT',
                        'DEADLINE',
                        '',
                      ].map(h => (
                        <Th key={h}>{h}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {custody.map((b: Any) => (
                      <tr key={b.item_code + '|' + b.lot_no}>
                        <Td>
                          <div style={monoTd}>{b.item_code}</div>
                          <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{nameOf(b)}</div>
                        </Td>
                        <Td style={monoTd}>{b.lot_no}</Td>
                        <Td style={monoTd}>{b.site_code}</Td>
                        <Td>{regimeLabel(b.customs_regime)}</Td>
                        <Td style={monoTd}>{b.origin_country || ''}</Td>
                        <Td style={monoTd}>{b.declaration_ref || ''}</Td>
                        <Td style={numTd}>{qty(b.received_qty)}</Td>
                        <Td style={numTd}>
                          {qty(Number(b.export_written_off_qty || 0) + Number(b.consumed_qty || 0))}
                        </Td>
                        <Td style={numTd}>{qty(b.released_qty)}</Td>
                        <Td style={{ ...numTd, fontWeight: 600 }}>{qty(b.balance_qty)}</Td>
                        <Td style={monoTd}>{b.uom}</Td>
                        <Td>
                          {b.deadline ? (
                            <span
                              style={{
                                color: b.days_left < 0 ? '#EF4444' : b.days_left <= 30 ? '#F97316' : C.text,
                                fontFamily: mono,
                                fontSize: 12,
                              }}
                            >
                              {dt(b.deadline)}
                            </span>
                          ) : (
                            ''
                          )}
                        </Td>
                        <Td>
                          {canEdit && Number(b.balance_qty) > 0 && (
                            <Btn
                              variant="ghost"
                              onClick={() =>
                                setRel({
                                  item_code: b.item_code,
                                  lot_no: b.lot_no,
                                  max: b.balance_qty,
                                  uom: b.uom,
                                  reason: 'LOCAL_USE_DUTY_PAID',
                                  released_on: today(),
                                })
                              }
                            >
                              RELEASE
                            </Btn>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '20px 0 8px' }}>CUSTOMS SITES</div>
            {sites.length === 0 ? (
              <Empty>NO SITES YET</Empty>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    {['SITE', 'NAME', 'REGIME', 'FROM', 'TO', 'LOTS'].map(h => (
                      <Th key={h}>{h}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sites.map((s: Any) => (
                    <tr
                      key={s.site_code}
                      onClick={() => canEdit && setSite({ ...s })}
                      style={{ cursor: canEdit ? 'pointer' : 'default' }}
                    >
                      <Td style={monoTd}>{s.site_code}</Td>
                      <Td>{s.name_en || s.name_ar}</Td>
                      <Td>{regimeLabel(s.customs_regime)}</Td>
                      <Td>{dt(s.effective_from)}</Td>
                      <Td>{dt(s.effective_to)}</Td>
                      <Td style={numTd}>{s.lots}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {(home.releases || []).length > 0 && (
              <>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '20px 0 8px' }}>
                  RELEASES WITHOUT EXPORT
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {['#', 'ITEM', 'LOT', 'REASON', 'QTY', 'DATE', 'DECLARATION', ''].map(h => (
                        <Th key={h}>{h}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {home.releases.map((r: Any) => (
                      <tr key={r.release_id}>
                        <Td style={monoTd}>
                          {r.release_id}
                          {r.kind === 'REVERSAL' ? ` ↩ ${r.reverses_id}` : ''}
                        </Td>
                        <Td style={monoTd}>{r.item_code}</Td>
                        <Td style={monoTd}>{r.lot_no}</Td>
                        <Td>
                          {r.kind === 'REVERSAL'
                            ? 'REVERSAL'
                            : REASONS.find(x => x.value === r.reason)?.label || r.reason}
                        </Td>
                        <Td style={numTd}>
                          {r.kind === 'REVERSAL' ? '-' : ''}
                          {qty(r.qty)}
                        </Td>
                        <Td>{dt(r.released_on)}</Td>
                        <Td style={monoTd}>{r.declaration_ref || ''}</Td>
                        <Td>
                          {canEdit && r.kind === 'RELEASE' && !r.reversed && (
                            <Btn
                              variant="ghost"
                              color={C.muted}
                              onClick={() => {
                                if (window.confirm('Reverse this release? The quantity comes back into custody.'))
                                  call('fn_cmp_release_reverse', { p_release_id: r.release_id }, 'REVERSED')
                              }}
                            >
                              REVERSE
                            </Btn>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}

        {tab === 'ICD' && (
          <div style={{ padding: 12 }}>
            {note(
              'Each released import customs declaration (ICD) line becomes its own custody lot (ICD no/line no) with the origin, regime, value and release date of the ICD. Every export deducts from the ICDs, nearest deadline first. Duty-paid ICDs are tracked too.',
            )}
            {!icd ? (
              <Empty>LOADING…</Empty>
            ) : (icd.icds || []).length === 0 ? (
              <Empty>NO IMPORT DECLARATIONS YET. ADD THEM ON THE CUSTOMS PAGE.</Empty>
            ) : (
              (icd.icds || []).map((d: Any) => {
                const open = (d.lines || []).some((l: Any) => !l.received && l.item_code)
                return (
                  <div key={d.declaration_id} style={{ marginBottom: 18 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                      <span style={{ fontFamily: mono, fontSize: 13, color: C.text }}>{d.declaration_no || '—'}</span>
                      <Badge color={C.blue}>{DECL_REGIME[d.regime] || d.regime}</Badge>
                      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
                        {d.status} · {dt(d.released_at)}
                      </span>
                      {canEdit && open && d.status === 'RELEASED' && (
                        <span style={{ marginLeft: 'auto' }}>
                          <Btn
                            onClick={() =>
                              setRecv({
                                declaration_id: d.declaration_id,
                                declaration_no: d.declaration_no,
                                site_code: sites[0]?.site_code || '',
                              })
                            }
                          >
                            RECEIVE INTO CUSTODY
                          </Btn>
                        </span>
                      )}
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr>
                            {[
                              'LINE',
                              'ITEM',
                              'ORIGIN',
                              'IMPORTED',
                              'UNIT',
                              'LOT',
                              'REGIME',
                              'USED IN EXPORTS',
                              'RELEASED',
                              'BALANCE',
                              'DEADLINE',
                              'EXPORTS',
                            ].map(h => (
                              <Th key={h}>{h}</Th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(d.lines || []).map((l: Any) => (
                            <tr key={l.line_id}>
                              <Td style={monoTd}>{l.line_no}</Td>
                              <Td>
                                <div style={monoTd}>{l.item_code || ''}</div>
                                <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>
                                  {l.description || ''}
                                </div>
                              </Td>
                              <Td style={monoTd}>
                                {l.origin_country || ''}
                                {l.preference && l.preference !== 'NONE' ? ` · ${l.preference}` : ''}
                              </Td>
                              <Td style={numTd}>{qty(l.quantity)}</Td>
                              <Td style={monoTd}>{l.uom || ''}</Td>
                              <Td style={monoTd}>
                                {l.received ? l.lot_no : <Badge color={C.muted}>NOT RECEIVED</Badge>}
                              </Td>
                              <Td>{l.customs_regime ? regimeLabel(l.customs_regime) : ''}</Td>
                              <Td style={numTd}>{l.received ? qty(l.written_off_qty) : ''}</Td>
                              <Td style={numTd}>{l.received ? qty(l.released_qty) : ''}</Td>
                              <Td style={{ ...numTd, fontWeight: 600 }}>{l.received ? qty(l.balance_qty) : ''}</Td>
                              <Td style={monoTd}>{dt(l.deadline)}</Td>
                              <Td style={{ fontFamily: mono, fontSize: 11 }}>
                                {(l.used_by || []).map((u: Any) => (
                                  <span
                                    key={u.consumption_id}
                                    onClick={() => openView(u.consumption_id)}
                                    style={{
                                      cursor: 'pointer',
                                      textDecoration: u.reversed ? 'line-through' : 'underline',
                                      marginRight: 6,
                                    }}
                                  >{`#${u.consumption_id} ${qty(u.qty)}`}</span>
                                ))}
                              </Td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}

        {tab === 'LOSS' && (
          <div style={{ padding: 12 }}>
            {note(
              'How each scheme treats each kind of loss and each scrap, by-product or co-product line when an export is written off. Check them against your customs approval.',
            )}
            {schemes.length === 0 ? (
              <Empty>NO SCHEMES FOR THIS COUNTRY</Empty>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <Th>LOSS OR LINE</Th>
                      {schemes.map((s: Any) => (
                        <Th key={s.scheme_code}>
                          {s.scheme_code} · {(REGIMES.find(r => r.value === s.kind) || { label: s.kind }).label}
                        </Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {SUBJECTS.map(subj => (
                      <tr key={subj}>
                        <Td>{SUBJECT_LABEL[subj]}</Td>
                        {schemes.map((s: Any) => {
                          const r = rule(s.scheme_code, subj)
                          return (
                            <Td key={s.scheme_code}>
                              {canEdit ? (
                                <select
                                  value={r?.treatment || ''}
                                  disabled={busy}
                                  onChange={e =>
                                    call(
                                      'fn_cmp_loss_rule_save',
                                      {
                                        p_scheme: s.scheme_code,
                                        p_subject: subj,
                                        p_treatment: e.target.value,
                                        p_confirmed_ref: r?.confirmed_ref || null,
                                        p_note: r?.note || null,
                                      },
                                      'Saved',
                                    )
                                  }
                                  style={{
                                    background: C.bg,
                                    color: TR_COLOR[r?.treatment || 'UNSET'],
                                    border: `1px solid ${C.border}`,
                                    borderRadius: 6,
                                    padding: '5px 6px',
                                    fontFamily: exo,
                                    fontSize: 12,
                                  }}
                                >
                                  {!r && <option value="">NOT SET</option>}
                                  {TREATMENTS.map(t => (
                                    <option key={t.value} value={t.value}>
                                      {t.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <Badge color={TR_COLOR[r?.treatment || 'UNSET']}>
                                  {TR_LABEL[r?.treatment || 'UNSET']}
                                </Badge>
                              )}
                            </Td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {note(
              'WRITE OFF: counted as used for the export. DUTY PAYABLE: duty is due on it. DEDUCT: reduces the write-off or the refund. IGNORE: not counted.',
            )}
          </div>
        )}

        {tab === 'EXP' && (
          <div style={{ padding: 12 }}>
            {note(
              'Works out which inputs an exported quantity used, through the customs-approved recipe valid on the export date, with losses, scrap and by-products, and deducts them from the import declarations (ICD) in custody: hand-picked ICDs first, then the nearest deadline. PREVIEW changes nothing; SAVE freezes it.',
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
              <Field label="EXPORTED ITEM" required>
                <Search
                  rpc="fn_bom_item_search"
                  supabase={supabase}
                  value={ex.item_code}
                  placeholder="Code or name"
                  keyOf={h => h.item_code}
                  render={h => `${h.item_code} · ${nameOf(h)}${h.has_recipe ? '' : ' · NO RECIPE'}`}
                  onPick={h => {
                    setEx((x: Any) => ({ ...x, item_code: h.item_code }))
                    setRes(null)
                  }}
                />
              </Field>
              <Field label="QUANTITY" required>
                <Input value={ex.qty} onChange={e => setEx((x: Any) => ({ ...x, qty: e.target.value }))} />
              </Field>
              <Field label="EXPORT DATE">
                <Input
                  type="date"
                  value={ex.as_of}
                  onChange={e => setEx((x: Any) => ({ ...x, as_of: e.target.value }))}
                />
              </Field>
              <Field label="BATCH SIZE">
                <Input
                  value={ex.batch_qty}
                  placeholder="Same as quantity"
                  onChange={e => setEx((x: Any) => ({ ...x, batch_qty: e.target.value }))}
                />
              </Field>
              <Field label="VARIANT CHOICES">
                <Input
                  value={ex.choices}
                  placeholder="SIZE=XL, WIDTH=150"
                  onChange={e => setEx((x: Any) => ({ ...x, choices: e.target.value }))}
                />
              </Field>
              <Field label="EXPORTED LOT">
                <Input
                  value={ex.output_lot}
                  onChange={e => setEx((x: Any) => ({ ...x, output_lot: e.target.value.toUpperCase() }))}
                />
              </Field>
              <Field label="HAND-PICKED ICDS">
                <Input
                  value={ex.pick}
                  placeholder="ITEM=ICD/1, ICD/2; ITEM2=ICD/3"
                  onChange={e => setEx((x: Any) => ({ ...x, pick: e.target.value }))}
                />
              </Field>
              <Field label="SCHEMES">
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 6 }}>
                  {schemes.map((s: Any) => (
                    <label
                      key={s.scheme_code}
                      style={{
                        fontFamily: mono,
                        fontSize: 12,
                        color: C.text,
                        display: 'flex',
                        gap: 4,
                        alignItems: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={ex.schemes.includes(s.scheme_code)}
                        onChange={e =>
                          setEx((x: Any) => ({
                            ...x,
                            schemes: e.target.checked
                              ? [...x.schemes, s.scheme_code]
                              : x.schemes.filter((c: string) => c !== s.scheme_code),
                          }))
                        }
                      />
                      {s.scheme_code}
                    </label>
                  ))}
                </div>
              </Field>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <Btn variant="ghost" disabled={busy} onClick={() => build(false)}>
                  {busy ? 'WORKING…' : 'PREVIEW'}
                </Btn>
                {canEdit && (
                  <Btn
                    disabled={busy || !res}
                    onClick={() => {
                      if (window.confirm('Freeze this export consumption and write the custody off?')) build(true)
                    }}
                  >
                    SAVE
                  </Btn>
                )}
              </div>
            </div>

            {res && (
              <div style={{ marginTop: 16 }}>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 6 }}>
                  {res.committed ? `SAVED AS #${res.consumption_id}` : 'PREVIEW'} · {res.item_code} · {qty(res.qty)}{' '}
                  {res.uom} · RECIPE {res.recipe_id} V{res.recipe_version}
                  {res.approval_id ? ` · CUSTOMS NORM ${res.approval_id}` : ' · ENGINEERING RECIPE'}
                </div>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '10px 0 6px' }}>
                  TOTALS PER INPUT
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        {['ITEM', 'UNIT', 'TREATMENT'].map(h => (
                          <Th key={h}>{h}</Th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(res.totals_by_item || {}).map(([code, t]: Any) => {
                        const { uom, ...rest } = t
                        return (
                          <tr key={code}>
                            <Td style={monoTd}>{code}</Td>
                            <Td style={monoTd}>{uom}</Td>
                            <Td>{tr(rest)}</Td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                  LOTS TAKEN FROM CUSTODY
                </div>
                {allocTable(res.allocations || [])}
                {(res.not_in_custody || []).length > 0 && (
                  <>
                    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                      NOT IN CUSTODY
                    </div>
                    {note(
                      (res.not_in_custody || [])
                        .map((n: Any) => `${n.item_code}: ${qty(n.qty_not_in_custody)}`)
                        .join(' · '),
                    )}
                  </>
                )}
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>ALL LEVELS</div>
                {linesTable(res.lines || [], true)}
              </div>
            )}

            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '24px 0 8px' }}>
              SAVED EXPORT CONSUMPTIONS
            </div>
            {(home.consumptions || []).length === 0 ? (
              <Empty>NONE SAVED YET</Empty>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {['#', 'ITEM', 'LOT', 'QTY', 'DATE', 'SCHEMES', 'LINES', 'STATUS'].map(h => (
                        <Th key={h}>{h}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {home.consumptions.map((c: Any) => (
                      <tr
                        key={c.consumption_id}
                        onClick={() => openView(c.consumption_id)}
                        style={{ cursor: 'pointer' }}
                      >
                        <Td style={monoTd}>{c.consumption_id}</Td>
                        <Td>
                          <div style={monoTd}>{c.output_item}</div>
                          <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{nameOf(c)}</div>
                        </Td>
                        <Td style={monoTd}>{c.output_lot || ''}</Td>
                        <Td style={numTd}>
                          {qty(c.qty)} {c.uom}
                        </Td>
                        <Td>{dt(c.as_of)}</Td>
                        <Td style={monoTd}>{(c.scheme_codes || []).join(', ')}</Td>
                        <Td style={numTd}>{c.lines}</Td>
                        <Td>
                          {c.kind === 'REVERSAL' ? (
                            <Badge color={C.muted}>{`REVERSAL OF #${c.reverses_id}`}</Badge>
                          ) : c.reversed ? (
                            <Badge color={C.muted}>REVERSED</Badge>
                          ) : (
                            <Badge color="#22C55E">ACTIVE</Badge>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        {tab === 'ORG' && (
          <div style={{ padding: 12 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <Btn variant={omode === 'ITEM' ? undefined : 'ghost'} onClick={() => setOmode('ITEM')}>
                PER ITEM
              </Btn>
              <Btn variant={omode === 'EXP' ? undefined : 'ghost'} onClick={() => setOmode('EXP')}>
                PER SAVED EXPORT
              </Btn>
            </div>
            {omode === 'ITEM' && (
              <div>
                {note(
                  'What-if before you export: the item is broken down through its recipe (with losses), each input is taken from the import declarations (ICD) you hold now, nearest deadline first unless you hand-pick, and every agreement is checked. Nothing is saved and no ICD is deducted.',
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
                  <Field label="EXPORTED ITEM" required>
                    <Search
                      rpc="fn_bom_item_search"
                      supabase={supabase}
                      value={ic.item_code}
                      placeholder="Code or name"
                      keyOf={h => h.item_code}
                      render={h => `${h.item_code} · ${nameOf(h)}${h.has_recipe ? '' : ' · NO RECIPE'}`}
                      onPick={h => {
                        setIc((x: Any) => ({ ...x, item_code: h.item_code }))
                        setIres(null)
                      }}
                    />
                  </Field>
                  <Field label="QUANTITY" required>
                    <Input value={ic.qty} onChange={e => setIc((x: Any) => ({ ...x, qty: e.target.value }))} />
                  </Field>
                  <Field label="AGREEMENT">
                    <Select
                      value={ic.scheme_code}
                      onChange={(v: string) => {
                        setIc((x: Any) => ({ ...x, scheme_code: v }))
                        setIres(null)
                      }}
                      options={[
                        { value: '', label: 'ALL AGREEMENTS' },
                        ...(om?.schemes || []).map((s: Any) => ({
                          value: s.scheme_code,
                          label: `${s.scheme_code} · ${s.name_en || ''}`,
                        })),
                      ]}
                    />
                  </Field>
                  <Field label="EX-WORKS VALUE">
                    <Input
                      value={ic.ex_works}
                      placeholder="Total, in company currency"
                      onChange={e => setIc((x: Any) => ({ ...x, ex_works: e.target.value }))}
                    />
                  </Field>
                  <Field label="EXPORT DATE">
                    <Input
                      type="date"
                      value={ic.as_of}
                      onChange={e => setIc((x: Any) => ({ ...x, as_of: e.target.value }))}
                    />
                  </Field>
                  <div style={{ gridColumn: 'span 2' }}>
                    <Field label="HAND-PICKED ICDS">
                      <Input
                        value={ic.pick}
                        placeholder="ITEM=ICD/1, ICD/2; ITEM2=ICD/3"
                        onChange={e => setIc((x: Any) => ({ ...x, pick: e.target.value }))}
                      />
                    </Field>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                    <Btn disabled={busy} onClick={checkItem}>
                      {busy ? 'WORKING…' : 'CHECK'}
                    </Btn>
                  </div>
                </div>
                {ires && (
                  <div style={{ marginTop: 16 }}>
                    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 6 }}>
                      {ires.item_code}
                      {ires.hs_code ? ` · HS ${ires.hs_code}` : ''} · {qty(ires.qty)} {ires.uom || ''} ·{' '}
                      {dt(ires.as_of)}
                    </div>
                    {!ires.hs_code &&
                      note(
                        'This item has no HS code: agreements with rules by HS chapter (PEM) cannot be checked until it has one.',
                      )}
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr>
                            {['AGREEMENT', 'RESULT', ''].map(h => (
                              <Th key={h}>{h}</Th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(ires.schemes || []).map((x: Any) => (
                            <tr
                              key={x.scheme_code}
                              onClick={() => setIsel(x.scheme_code)}
                              style={{
                                cursor: 'pointer',
                                background: isel === x.scheme_code ? 'rgba(249,115,22,0.08)' : undefined,
                              }}
                            >
                              <Td style={monoTd}>{x.scheme_code}</Td>
                              <Td>
                                {x.qualifies === null || x.qualifies === undefined ? (
                                  <Badge color={C.muted}>CANNOT CHECK</Badge>
                                ) : (
                                  <Badge color={x.qualifies ? '#22C55E' : '#EF4444'}>
                                    {x.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}
                                  </Badge>
                                )}
                              </Td>
                              <Td style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{x.error || ''}</Td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {(() => {
                      const x = (ires.schemes || []).find((y: Any) => y.scheme_code === isel)
                      return x && !x.error ? (
                        <>
                          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                            {x.scheme_code} · <span>RULES</span>
                          </div>
                          {rulesTable(x.rules)}
                          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                            ORIGIN SHARE
                          </div>
                          {contentTable(x.content)}
                        </>
                      ) : null
                    })()}
                    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                      ICDS THAT WOULD BE DEDUCTED
                    </div>
                    {allocTable(ires.allocations || [])}
                    {(ires.not_in_custody || []).length > 0 && (
                      <>
                        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                          NOT IN CUSTODY (COUNTS AS NON-ORIGINATING)
                        </div>
                        {note(
                          (ires.not_in_custody || [])
                            .map((n: Any) => `${n.item_code}: ${qty(n.qty_not_in_custody)}`)
                            .join(' · '),
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
            {omode === 'EXP' && (
              <div>
                {note(
                  'Checks whether a saved export qualifies for a preferential agreement: the inputs come from the export consumption (lots taken from custody, with their origin), the local and member-country share is compared with each rule of the agreement. Input not in custody counts as non-originating.',
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
                  <Field label="EXPORT" required>
                    <Select
                      value={String(oc.consumption_id)}
                      onChange={(v: string) => {
                        setOc((x: Any) => ({ ...x, consumption_id: v }))
                        setOres(null)
                      }}
                      options={[
                        { value: '', label: '—' },
                        ...(home.consumptions || [])
                          .filter((c: Any) => c.kind !== 'REVERSAL' && !c.reversed)
                          .map((c: Any) => ({
                            value: String(c.consumption_id),
                            label: `#${c.consumption_id} · ${c.output_item} · ${qty(c.qty)} ${c.uom} · ${dt(c.as_of)}`,
                          })),
                      ]}
                    />
                  </Field>
                  <Field label="AGREEMENT" required>
                    <Select
                      value={oc.scheme_code}
                      onChange={(v: string) => {
                        setOc((x: Any) => ({ ...x, scheme_code: v }))
                        setOres(null)
                      }}
                      options={[
                        { value: '', label: '—' },
                        ...(om?.schemes || []).map((s: Any) => ({
                          value: s.scheme_code,
                          label: `${s.scheme_code} · ${s.name_en || ''}`,
                        })),
                      ]}
                    />
                  </Field>
                  <Field label="EX-WORKS VALUE">
                    <Input
                      value={oc.ex_works}
                      placeholder="Total, in company currency"
                      onChange={e => setOc((x: Any) => ({ ...x, ex_works: e.target.value }))}
                    />
                  </Field>
                  <Field label="REFERENCE">
                    <Input
                      value={oc.reference}
                      placeholder="Certificate or declaration no"
                      onChange={e => setOc((x: Any) => ({ ...x, reference: e.target.value }))}
                    />
                  </Field>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                    <Btn variant="ghost" disabled={busy} onClick={() => checkOrigin(false)}>
                      {busy ? 'WORKING…' : 'CHECK'}
                    </Btn>
                    {canEdit && (
                      <Btn disabled={busy || !ores} onClick={() => checkOrigin(true)}>
                        SAVE RESULT
                      </Btn>
                    )}
                  </div>
                </div>

                {ores && (
                  <div style={{ marginTop: 16 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                      <Badge color={ores.qualifies ? '#22C55E' : '#EF4444'}>
                        {ores.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}
                      </Badge>
                      <span style={monoTd}>
                        {ores.scheme_code} · {ores.item_code}
                        {ores.hs_code ? ` · HS ${ores.hs_code}` : ''} · {qty(ores.qty)} {ores.uom} · {dt(ores.as_of)}
                        {ores.determination_id ? ` · SAVED AS #${ores.determination_id}` : ''}
                      </span>
                    </div>
                    {rulesTable(ores.rules)}
                    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                      ORIGIN SHARE
                    </div>
                    {contentTable(ores.content)}
                  </div>
                )}
              </div>
            )}

            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '24px 0 8px' }}>SAVED RESULTS</div>
            {(om?.results || []).length === 0 ? (
              <Empty>NO RESULTS SAVED YET</Empty>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {['#', 'EXPORT', 'ITEM', 'AGREEMENT', 'DATE', 'EX-WORKS VALUE', 'REFERENCE', 'RESULT'].map(h => (
                        <Th key={h}>{h}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {om.results.map((d: Any) => (
                      <tr key={d.id}>
                        <Td style={monoTd}>{d.id}</Td>
                        <Td style={monoTd}>{d.consumption_id ? `#${d.consumption_id}` : d.lot_no || ''}</Td>
                        <Td style={monoTd}>{d.item_code}</Td>
                        <Td style={monoTd}>{d.scheme_code}</Td>
                        <Td>{dt(d.as_of)}</Td>
                        <Td style={numTd}>{qty(d.ex_works)}</Td>
                        <Td style={monoTd}>{d.reference || ''}</Td>
                        <Td>
                          <Badge color={d.qualifies ? '#22C55E' : '#EF4444'}>
                            {d.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}
                          </Badge>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '24px 0 8px' }}>
              AGREEMENTS AND RULES
            </div>
            {(om?.schemes || []).map((s: Any) => (
              <div key={s.scheme_code} style={{ marginBottom: 10 }}>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.text }}>
                  {s.scheme_code} · {s.name_en || ''}
                </div>
                {(s.rules || []).map((r: Any, i: number) => (
                  <div
                    key={i}
                    style={{
                      fontFamily: exo,
                      fontSize: 12,
                      color: C.muted,
                      display: 'flex',
                      gap: 8,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      marginLeft: 12,
                    }}
                  >
                    <span style={monoTd}>
                      {r.rule_set} · {r.rule_code}
                      {r.hs_prefix ? ` · HS ${r.hs_prefix}` : ''} · {r.group_code}{' '}
                      <span>{r.measure === 'MIN_PCT' ? 'AT LEAST' : 'AT MOST'}</span> {qty(r.pct)}%
                    </span>
                    {r.provisional && <Badge color="#A855F7">PROVISIONAL</Badge>}
                    {r.source && <span style={{ color: C.faint }}>{r.source}</span>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Drawer
        open={!!site}
        onClose={() => setSite(null)}
        kicker="CUSTOMS SITE"
        title={site?._new ? 'NEW SITE' : site?.site_code || ''}
        width={560}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setSite(null)}>
              CANCEL
            </Btn>
            <Btn
              disabled={busy}
              onClick={async () => {
                if (await call('fn_cmp_site_save', { p: site }, 'Saved')) setSite(null)
              }}
            >
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {site && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
            <Field label="SITE CODE" required>
              <Input
                value={site.site_code || ''}
                maxLength={20}
                style={!site._new ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={e =>
                  setSite((s: Any) => ({ ...s, site_code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') }))
                }
              />
            </Field>
            <Field label="CUSTOMS REGIME" required>
              <Select
                value={site.customs_regime}
                onChange={(v: string) => setSite((s: Any) => ({ ...s, customs_regime: v }))}
                options={REGIMES}
              />
            </Field>
            <Field label="NAME (ENGLISH)" required>
              <Input
                value={site.name_en || ''}
                onChange={e => setSite((s: Any) => ({ ...s, name_en: e.target.value }))}
              />
            </Field>
            <Field label="NAME (ARABIC)">
              <Input
                dir="rtl"
                value={site.name_ar || ''}
                onChange={e => setSite((s: Any) => ({ ...s, name_ar: e.target.value }))}
              />
            </Field>
            <Field label="VALID FROM">
              <Input
                type="date"
                value={dt(site.effective_from)}
                style={!site._new ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={e => setSite((s: Any) => ({ ...s, effective_from: e.target.value }))}
              />
            </Field>
            <Field label="VALID TO">
              <Input
                type="date"
                value={dt(site.effective_to)}
                onChange={e => setSite((s: Any) => ({ ...s, effective_to: e.target.value }))}
              />
            </Field>
          </div>
        )}
        {note(
          'Lots received at a temporary admission, drawback, free zone or economic zone site are under customs custody. The regime of a site with lots cannot change.',
        )}
      </Drawer>

      <Drawer
        open={!!lot}
        onClose={() => setLot(null)}
        kicker="IMPORTED LOT"
        title="NEW IMPORTED LOT"
        width={720}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setLot(null)}>
              CANCEL
            </Btn>
            <Btn
              disabled={busy}
              onClick={async () => {
                if (await call('fn_cmp_lot_save', { p: lot }, 'Saved')) setLot(null)
              }}
            >
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {lot && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
            <Field label="ITEM" required>
              <Search
                rpc="fn_bom_item_search"
                supabase={supabase}
                value={lot.item_code || ''}
                placeholder="Code or name"
                keyOf={h => h.item_code}
                render={h => `${h.item_code} · ${nameOf(h)} · ${h.base_uom || ''}`}
                onPick={h => setLot((l: Any) => ({ ...l, item_code: h.item_code, uom: h.base_uom }))}
              />
            </Field>
            <Field label="LOT NO" required>
              <Input
                value={lot.lot_no || ''}
                onChange={e => setLot((l: Any) => ({ ...l, lot_no: e.target.value.toUpperCase() }))}
              />
            </Field>
            <Field label="SITE" required>
              <Select
                value={lot.site_code}
                onChange={(v: string) => setLot((l: Any) => ({ ...l, site_code: v }))}
                options={custodySites.map(s => ({
                  value: s.site_code,
                  label: `${s.site_code} · ${regimeLabel(s.customs_regime)}`,
                }))}
              />
            </Field>
            <Field label={`QUANTITY${lot.uom ? ' (' + lot.uom + ')' : ''}`} required>
              <Input value={lot.qty || ''} onChange={e => setLot((l: Any) => ({ ...l, qty: e.target.value }))} />
            </Field>
            <Field label="SUPPLIER">
              <Search
                rpc="fn_cmp_partner_search"
                supabase={supabase}
                value={lot.partner_name || ''}
                placeholder="Leave empty for an opening balance"
                keyOf={h => h.name}
                render={h => `${h.name} · ${h.country_code || ''}`}
                onPick={h =>
                  setLot((l: Any) => ({
                    ...l,
                    partner_uid: h.partner_uid,
                    partner_name: h.name,
                    origin_country: l.origin_country || h.country_code,
                  }))
                }
              />
            </Field>
            <Field label="IMPORT DECLARATION">
              <Input
                value={lot.declaration_ref || ''}
                onChange={e => setLot((l: Any) => ({ ...l, declaration_ref: e.target.value }))}
              />
            </Field>
            <Field label="RECEIVED ON">
              <Input
                type="date"
                value={lot.received_on || ''}
                onChange={e => setLot((l: Any) => ({ ...l, received_on: e.target.value }))}
              />
            </Field>
            <Field label="CUSTOMS RELEASE DATE">
              <Input
                type="date"
                value={lot.customs_release_date || ''}
                onChange={e => setLot((l: Any) => ({ ...l, customs_release_date: e.target.value }))}
              />
            </Field>
            <Field label="ORIGIN COUNTRY">
              <Input
                value={lot.origin_country || ''}
                maxLength={2}
                placeholder="CN"
                onChange={e => setLot((l: Any) => ({ ...l, origin_country: e.target.value.toUpperCase() }))}
              />
            </Field>
            <Field label="ORIGIN PROOF">
              <Select
                value={lot.origin_basis}
                onChange={(v: string) => setLot((l: Any) => ({ ...l, origin_basis: v }))}
                options={BASIS}
              />
            </Field>
            <Field label="ORIGIN DOCUMENT NO">
              <Input
                value={lot.origin_document_ref || ''}
                onChange={e => setLot((l: Any) => ({ ...l, origin_document_ref: e.target.value }))}
              />
            </Field>
            <Field label="CONSIGNMENT">
              <Input
                value={lot.consignment_ref || ''}
                onChange={e => setLot((l: Any) => ({ ...l, consignment_ref: e.target.value }))}
              />
            </Field>
          </div>
        )}
        {note(
          'The deadline is the customs release date plus the scheme period plus any approved extension. A saved lot is never changed: its quantities are history.',
        )}
      </Drawer>

      <Drawer
        open={!!recv}
        onClose={() => setRecv(null)}
        kicker="RECEIVE INTO CUSTODY"
        title={recv?.declaration_no || ''}
        width={560}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setRecv(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy} onClick={receiveIcd}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {recv && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
            <Field label="SITE" required>
              <Select
                value={recv.site_code}
                onChange={(v: string) => setRecv((r: Any) => ({ ...r, site_code: v }))}
                options={sites.map(s => ({
                  value: s.site_code,
                  label: `${s.site_code} · ${regimeLabel(s.customs_regime)}`,
                }))}
              />
            </Field>
            <Field label="SUPPLIER">
              <Search
                rpc="fn_cmp_partner_search"
                supabase={supabase}
                value={recv.partner_name || ''}
                placeholder="Leave empty for an opening balance"
                keyOf={h => h.name}
                render={h => `${h.name} · ${h.country_code || ''}`}
                onPick={h => setRecv((r: Any) => ({ ...r, partner_uid: h.partner_uid, partner_name: h.name }))}
              />
            </Field>
          </div>
        )}
        {note(
          'Every item line of this ICD not yet in custody becomes a lot named ICD no/line no. Origin, regime, value and release date are taken from the ICD.',
        )}
      </Drawer>

      <Drawer
        open={!!rel}
        onClose={() => setRel(null)}
        kicker="RELEASE WITHOUT EXPORT"
        title={rel ? `${rel.item_code} / ${rel.lot_no}` : ''}
        width={520}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setRel(null)}>
              CANCEL
            </Btn>
            <Btn
              disabled={busy}
              onClick={async () => {
                if (await call('fn_cmp_release_save', { p: rel }, 'Saved')) setRel(null)
              }}
            >
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {rel && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
            <Field label="REASON" required>
              <Select
                value={rel.reason}
                onChange={(v: string) => setRel((r: Any) => ({ ...r, reason: v }))}
                options={REASONS}
              />
            </Field>
            <Field label={`QUANTITY (MAX ${qty(rel.max)} ${rel.uom || ''})`} required>
              <Input value={rel.qty || ''} onChange={e => setRel((r: Any) => ({ ...r, qty: e.target.value }))} />
            </Field>
            <Field label="DATE">
              <Input
                type="date"
                value={rel.released_on || ''}
                onChange={e => setRel((r: Any) => ({ ...r, released_on: e.target.value }))}
              />
            </Field>
            <Field label="CUSTOMS DECLARATION">
              <Input
                value={rel.declaration_ref || ''}
                onChange={e => setRel((r: Any) => ({ ...r, declaration_ref: e.target.value }))}
              />
            </Field>
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="NOTE">
                <Input value={rel.note || ''} onChange={e => setRel((r: Any) => ({ ...r, note: e.target.value }))} />
              </Field>
            </div>
          </div>
        )}
      </Drawer>

      <Drawer
        open={!!view}
        onClose={() => setView(null)}
        kicker="EXPORT CONSUMPTION"
        title={view ? `#${view.consumption_id} · ${view.output_item}` : ''}
        width={1100}
        footer={
          <>
            <span style={{ flex: 1 }} />
            {canEdit &&
              view &&
              view.kind !== 'REVERSAL' &&
              !(home.consumptions || []).find((c: Any) => c.consumption_id === view.consumption_id)?.reversed && (
                <Btn variant="ghost" color="#EF4444" disabled={busy} onClick={() => reverse(view.consumption_id)}>
                  REVERSE
                </Btn>
              )}
            <Btn variant="ghost" color={C.muted} onClick={() => setView(null)}>
              CLOSE
            </Btn>
          </>
        }
      >
        {view && (
          <Fragment>
            {note(
              `${qty(view.qty)} ${view.uom} · ${dt(view.as_of)} · ${(view.scheme_codes || []).join(', ')} · RECIPE ${view.recipe_id} V${view.recipe_version}${view.kind === 'REVERSAL' ? ` · REVERSAL OF #${view.reverses_id}` : ''}`,
            )}
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '10px 0 6px' }}>
              LOTS TAKEN FROM CUSTODY
            </div>
            {allocTable(view.allocations || [])}
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>ALL LEVELS</div>
            {linesTable(view.lines || [], false)}
          </Fragment>
        )}
      </Drawer>
      {node}
    </div>
  )
}
