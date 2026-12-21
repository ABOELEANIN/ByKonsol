'use client'
import { errorText } from '@/shared/lib/format'
import Link from 'next/link'
import PortPicker from '@/shared/ui/PortPicker'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useRouter } from 'next/navigation'

import { getTenantId } from '@/infra/session/tenantClient'

const MODULE_MAP: Record<string, string> = {
  FOU: '565e0f39-82a0-4094-9267-1e8d70355ad4',
  FIN: 'b2342ba8-d044-411d-b335-db1e798fbf16',
  LOU: '585e685c-8ab0-4373-a840-0fa1bd4a9dda',
  LIN: '73c40bb8-a2cf-4223-98fa-443381b7c5d3',
}

const MODULE_TEMPLATE_MAP: Record<string, string> = {
  FOU: 'f9153a95-e0fa-4762-ba2d-284c08fb395b',
  FIN: 'd5b1c813-2136-4230-b89e-313f5edf9eed',
  LOU: 'c199c7c2-1353-43bf-b084-51f861a60bc8',
  LIN: '53cb6b8e-5b9a-4dcb-9171-9dfde54e9ff6',
}

const moduleColor: Record<string, string> = {
  FOU: '#38BDF8',
  FIN: '#A855F7',
  LOU: '#22C55E',
  LIN: '#F97316',
}

const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP']

const field = (label: string, children: React.ReactNode) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <label
      style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}
    >
      {label}
    </label>
    {children}
  </div>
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

export default function NewShipmentForm({ counterparties }: { counterparties: { id: string; name: string }[] }) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({
    module_code: 'FOU',
    reference: '',
    description: '',
    counterparty_id: '',
    port_of_loading: '',
    port_of_discharge: '',
    incoterm: 'FOB',
    bl_type: '',
    bl_originals: '',
  })

  function set(k: keyof typeof form, v: string) {
    setForm(f => ({ ...f, [k]: v }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const supabase = createClient()
      const module_id = MODULE_MAP[form.module_code]
      const tenantId = await getTenantId()
      // Use this company's default process for the module; ByKonsol keeps its seeded templates
      const { data: ownTpl } = await supabase
        .from('templates')
        .select('id, is_default')
        .eq('tenant_id', tenantId)
        .eq('module_id', module_id)
        .eq('is_active', true)
        .order('is_default', { ascending: false })
        .limit(1)
      const template_id = ownTpl?.[0]?.id ?? MODULE_TEMPLATE_MAP[form.module_code] ?? null

      // 1. Create shipment
      const { data: shipment, error: err } = await supabase
        .from('shipments')
        .insert({
          tenant_id: tenantId,
          module_id,
          template_id,
          reference: form.reference.trim(),
          description: form.description || null,
          counterparty_id: form.counterparty_id || null,
          port_of_loading: form.port_of_loading || null,
          port_of_discharge: form.port_of_discharge || null,
          incoterm: form.incoterm || null,
          bl_type: form.bl_type || null,
          bl_originals: form.bl_originals ? parseInt(form.bl_originals) : null,
          status: 'PENDING',
        })
        .select('id, template_id')
        .single()

      if (err || !shipment) throw new Error(err?.message ?? 'Failed to create shipment')

      // 2. Start the shipment: a template with a workflow opens its first steps, otherwise all steps open
      const { error: startErr } = await supabase.rpc('fn_shipment_start', { p_shipment: shipment.id })
      if (startErr) throw new Error(startErr.message)

      router.push(`/shipments/${shipment.id}`)
    } catch (e) {
      setError(errorText(e))
      setSaving(false)
    }
  }

  const color = moduleColor[form.module_code] ?? '#38BDF8'

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: 680 }}>
      {/* Module selector */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 28 }}>
        {Object.keys(MODULE_MAP).map(m => (
          <button
            key={m}
            type="button"
            onClick={() => set('module_code', m)}
            style={{
              flex: 1,
              padding: '14px 10px',
              borderRadius: 8,
              border: `1px solid ${form.module_code === m ? moduleColor[m] : 'var(--byk-border)'}`,
              background: form.module_code === m ? `${moduleColor[m]}14` : 'var(--byk-bg)',
              color: form.module_code === m ? moduleColor[m] : 'var(--byk-dim)',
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

      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderLeft: `3px solid ${color}`,
          borderRadius: 10,
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        {/* Reference + counterparty */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {field(
            'REFERENCE',
            <input
              style={inputStyle}
              required
              placeholder="e.g. FOU-2026-001"
              value={form.reference}
              onChange={e => set('reference', e.target.value)}
            />,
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

        {field(
          'DESCRIPTION',
          <input
            style={inputStyle}
            placeholder="Brief shipment description"
            value={form.description}
            onChange={e => set('description', e.target.value)}
          />,
        )}

        {/* Ports */}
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
      </div>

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
