'use client'
import Link from 'next/link'
import PortPicker from '@/shared/ui/PortPicker'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { needed, recordOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { orderQueue, shipmentFromOrders } from '../data/goods'
import { findProcess } from '../data/shipments'
import { kindOf, type Picked, type Queue, type QueueLine } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'
import LinePicker from './LinePicker'
import { useRouter } from 'next/navigation'
import { INCOTERMS, incotermWarning } from '@/shared/lib/incoterms'
import { modesOf } from '@/shared/lib/loadTypes'
import { useModulesOff } from '@/features/company/features'

import { getTenantId } from '@/infra/session/tenantClient'

const MODULES = ['FOU', 'FIN', 'LOU', 'LIN']

const moduleColor: Record<string, string> = {
  FOU: '#129AF1',
  FIN: '#8844F5',
  LOU: '#22C55E',
  LIN: '#F97316',
}

const field = (label: string, children: React.ReactNode) => (
  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <span
      style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}
    >
      {label}
    </span>
    {children}
  </label>
)

const inputStyle: React.CSSProperties = {
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  padding: '10px 14px',
  color: 'var(--byk-text)',
  fontFamily: "'Poppins',sans-serif",
  fontSize: 14,
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
}

const selectStyle: React.CSSProperties = { ...inputStyle, appearance: 'none' as const }

const EMPTY = {
  module_code: '',
  mot_code: '',
  description: '',
  counterparty_id: '',
  port_of_loading: '',
  port_of_discharge: '',
  incoterm: 'FCA',
  bl_type: '',
  bl_originals: '',
}

/** The organization's own process for the module, else the one ByKONSOL recommends to everyone. */
async function processOf(supabase: Db, tenantId: string, module: string) {
  const found = needed(await findProcess(supabase, tenantId, module)) || []
  const process = found.find(p => p.tenant_id === tenantId) ?? found[0]
  if (!process) throw new Error('There is no process for this module yet.')
  return process
}

/** What is saved of the form: a field left empty has no value. */
function recordOfForm(form: typeof EMPTY) {
  const filled = (k: keyof typeof EMPTY) => form[k] || null
  return {
    // the database gives the reference: organization, flow, mode of transport and number
    reference: '',
    mot_code: form.mot_code,
    description: filled('description'),
    counterparty_id: filled('counterparty_id'),
    port_of_loading: filled('port_of_loading'),
    port_of_discharge: filled('port_of_discharge'),
    incoterm: filled('incoterm'),
    bl_type: filled('bl_type'),
    bl_originals: form.bl_originals ? parseInt(form.bl_originals) : null,
  }
}

type SetField = (k: keyof typeof EMPTY, v: string) => void
type Counterparty = { id: string; name: string }

/** Which way the goods go: abroad or at home, out or in */
function ModuleChoice({ modules, chosen, set }: { modules: string[]; chosen: string; set: SetField }) {
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 28 }}>
      {modules.map(m => (
        <button
          key={m}
          type="button"
          onClick={() => set('module_code', m)}
          style={{
            flex: 1,
            padding: '14px 10px',
            borderRadius: 8,
            border: `1px solid ${chosen === m ? moduleColor[m] : 'var(--byk-border)'}`,
            background: chosen === m ? `${moduleColor[m]}14` : 'var(--byk-bg)',
            color: chosen === m ? moduleColor[m] : 'var(--byk-dim)',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 900,
            fontSize: 14,
            letterSpacing: '0.03em',
            cursor: 'pointer',
            transition: 'all 0.15s',
          }}
        >
          {m}
        </button>
      ))}
    </div>
  )
}

function PortsAndTerms({ form, set }: { form: typeof EMPTY; set: SetField }) {
  const warning = incotermWarning(form.incoterm, form.mot_code)
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {field(
          'PORT OF LOADING',
          <PortPicker value={form.port_of_loading} onChange={v => set('port_of_loading', v)} />,
        )}
        {field(
          'PORT OF DISCHARGE',
          <PortPicker value={form.port_of_discharge} onChange={v => set('port_of_discharge', v)} />,
        )}
      </div>

      {/* Incoterm + B/L */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
        {field(
          'INCOTERM',
          <select style={selectStyle} value={form.incoterm} onChange={e => set('incoterm', e.target.value)}>
            {INCOTERMS.map(i => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>,
        )}
        {field(
          'B/L TYPE',
          <select style={selectStyle} value={form.bl_type} onChange={e => set('bl_type', e.target.value)}>
            <option value="">—</option>
            <option value="ORIGINAL">ORIGINAL</option>
            <option value="SEAWAY">SEAWAY</option>
            <option value="EXPRESS">EXPRESS</option>
            <option value="TELEX">TELEX</option>
          </select>,
        )}
        {field(
          'B/L ORIGINALS',
          <input
            type="number"
            style={inputStyle}
            placeholder="3"
            min={0}
            max={9}
            value={form.bl_originals}
            onChange={e => set('bl_originals', e.target.value)}
          />,
        )}
      </div>
      {warning && (
        <div role="status" style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: '#F97316' }}>
          {warning}
        </div>
      )}
    </>
  )
}

function WhoAndWhat({
  form,
  kind,
  set,
  counterparties,
}: {
  form: typeof EMPTY
  kind: string
  set: SetField
  counterparties: Counterparty[]
}) {
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {field(
          'MODE OF TRANSPORT *',
          <select style={selectStyle} required value={form.mot_code} onChange={e => set('mot_code', e.target.value)}>
            <option value="">— select —</option>
            {modesOf(kind).map(m => (
              <option key={m.code} value={m.code}>
                {m.label}
              </option>
            ))}
          </select>,
        )}
        {field(
          'COUNTERPARTY',
          <select
            style={selectStyle}
            value={form.counterparty_id}
            onChange={e => set('counterparty_id', e.target.value)}
          >
            <option value="">— select —</option>
            {counterparties.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>,
        )}
      </div>
      <div style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-dim)' }}>
        The reference is given when you create the shipment: organization, flow, mode of transport and number.
      </div>

      {field(
        'DESCRIPTION',
        <input
          style={inputStyle}
          placeholder="Brief shipment description"
          value={form.description}
          onChange={e => set('description', e.target.value)}
        />,
      )}
    </>
  )
}

function Refused({ error }: { error: string }) {
  return (
    <>
      {error && (
        <div
          style={{
            marginTop: 16,
            padding: '10px 16px',
            background: 'rgba(251,113,133,0.1)',
            border: '1px solid rgba(251,113,133,0.3)',
            borderRadius: 6,
            fontFamily: "'Poppins',sans-serif",
            fontSize: 13,
            color: '#FB7185',
          }}
        >
          ERROR: {error}
        </div>
      )}
    </>
  )
}

/** Lines that were ticked on APPROVED ORDERS, with what is still free of each */
async function takenAlong(start: Start): Promise<Picked[]> {
  const answer = await orderQueue(createClient(), { kind: start.kind, show: 'READY', lines: start.lines })
  return (recordOf<Queue>(needed(answer))?.lines ?? []).map(line => ({ line, qty: String(line.available) }))
}

type Start = { kind: OrderKind; lines: string[] }
/** The first kind of shipment this person may use for these orders */
const firstFor = (kind: OrderKind | undefined, modules: string[]) => modules.find(m => !kind || kindOf(m) === kind)

export default function NewShipmentForm({ counterparties, start }: { counterparties: Counterparty[]; start?: Start }) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState(EMPTY)
  const [goods, setGoods] = useState<Picked[]>([])
  const off = useModulesOff()
  const modules = MODULES.filter(m => !off.includes(m))
  // the first kind this person may use, until another one is chosen
  const kind = modules.includes(form.module_code) ? form.module_code : (firstFor(start?.kind, modules) ?? 'FOU')

  function set(k: keyof typeof form, v: string) {
    setForm(f => ({ ...f, [k]: v }))
    if (k !== 'module_code') return
    // another way of shipping starts from other orders
    if (kindOf(v) !== kindOf(kind)) setGoods([])
    if (!modesOf(v).some(m => m.code === form.mot_code)) setForm(f => ({ ...f, mot_code: '' }))
  }
  /** The first line also says with whom, and on which terms. */
  function termsOf(line: QueueLine) {
    const known = counterparties.some(c => c.id === line.party)
    setForm(f => ({
      ...f,
      counterparty_id: f.counterparty_id || (known ? line.party! : ''),
      incoterm: line.incoterm || f.incoterm,
    }))
  }
  function choose(lines: Picked[], added?: QueueLine) {
    setGoods(lines)
    if (added && lines.length === 1) termsOf(added)
  }
  useEffect(() => {
    if (!start?.lines.length) return
    takenAlong(start).then(
      lines => (setGoods(lines), lines[0] && termsOf(lines[0].line)),
      e => setError(errorText(e)),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, when the page opens
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!goods.length) return setError('Choose the goods of an approved order first')
    setSaving(true)
    setError('')
    try {
      const supabase = createClient()
      const process = await processOf(supabase, await getTenantId(), kind)
      const lines = goods.map(g => ({ line_id: g.line.id, qty: Number(g.qty) }))
      // created and started together: when anything is refused, nothing of it stays
      const id = needed(await shipmentFromOrders(supabase, { template_id: process.id, ...recordOfForm(form), lines }))
      router.push(`/shipments/${id}`)
    } catch (e) {
      setError(errorText(e))
      setSaving(false)
    }
  }

  const color = moduleColor[kind] ?? '#129AF1'

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: 680 }}>
      <ModuleChoice modules={modules} chosen={kind} set={set} />
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderInlineStart: `3px solid ${color}`,
          borderRadius: 10,
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <LinePicker kind={kindOf(kind)} chosen={goods} set={choose} />
        <WhoAndWhat {...{ form, kind, set, counterparties }} />
        <PortsAndTerms {...{ form, set }} />
      </div>

      <Refused {...{ error }} />
      <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
        <button
          type="submit"
          disabled={saving}
          style={{
            background: saving ? 'var(--byk-muted)' : color,
            color: 'var(--byk-bg)',
            border: 'none',
            borderRadius: 7,
            padding: '12px 32px',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 900,
            fontSize: 13,
            letterSpacing: '0.03em',
            cursor: saving ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s',
          }}
        >
          {saving ? 'CREATING…' : 'CREATE SHIPMENT'}
        </button>
        <Link
          href="/shipments"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: '12px 24px',
            border: '1px solid var(--byk-border)',
            borderRadius: 7,
            color: 'var(--byk-dim)',
            textDecoration: 'none',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 13,
            letterSpacing: '0.03em',
          }}
        >
          CANCEL
        </Link>
      </div>
    </form>
  )
}
