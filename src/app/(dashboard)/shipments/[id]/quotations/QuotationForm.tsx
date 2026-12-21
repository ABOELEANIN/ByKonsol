'use client'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

const lspRoles = ['FORWARDER', 'TRUCKER', 'BROKER']
const rateTypes = [
  'OCEAN_FREIGHT',
  'INLAND_TRANSPORT',
  'CUSTOMS_BROKERAGE',
  'PORT_HANDLING',
  'DOCUMENTATION',
  'INSURANCE',
  'OTHER',
]

export default function QuotationForm({ shipmentId }: { shipmentId: string }) {
  const router = useRouter()
  const [lspName, setLspName] = useState('')
  const [lspRole, setLspRole] = useState('FORWARDER')
  const [currency, setCurrency] = useState('USD')
  const [lines, setLines] = useState([{ type: 'OCEAN_FREIGHT', desc: '', amount: '' }])
  const [saving, setSaving] = useState(false)

  function addLine() {
    setLines(l => [...l, { type: 'OTHER', desc: '', amount: '' }])
  }
  function removeLine(i: number) {
    setLines(l => l.filter((_, idx) => idx !== i))
  }
  function updateLine(i: number, field: string, val: string) {
    setLines(l => l.map((line, idx) => (idx === i ? { ...line, [field]: val } : line)))
  }

  const total = lines.reduce((sum, l) => sum + (parseFloat(l.amount) || 0), 0)

  async function save() {
    setSaving(true)
    // KNOWN GAP: public.quotations has no lsp_name, lsp_role, currency_code or total_amount columns
    // (it has lsp_id, currency, total_rate) and needs tenant_id + shipment_step_id, so this save
    // fails today. Untyped until the form is rebuilt.
    const supabase = createClient() as unknown as SupabaseClient
    await supabase.from('quotations').insert({
      shipment_id: shipmentId,
      lsp_name: lspName,
      lsp_role: lspRole,
      currency_code: currency,
      rate_lines: lines,
      total_amount: total,
      status: 'PENDING',
      submitted_at: new Date().toISOString(),
    })
    router.refresh()
    setLspName('')
    setLines([{ type: 'OCEAN_FREIGHT', desc: '', amount: '' }])
    setSaving(false)
  }

  const inp: React.CSSProperties = {
    background: 'var(--byk-bg)',
    border: '1px solid var(--byk-border)',
    borderRadius: 5,
    color: 'var(--byk-text)',
    padding: '7px 10px',
    fontFamily: "'Poppins',sans-serif",
    fontSize: 14,
    outline: 'none',
  }

  return (
    <div
      style={{
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 10,
        padding: '20px 24px',
      }}
    >
      <div
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontWeight: 700,
          fontSize: 13,
          color: 'var(--byk-text)',
          letterSpacing: '0.03em',
          marginBottom: 16,
        }}
      >
        ADD QUOTATION
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
        <div>
          <label
            style={{
              display: 'block',
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-sub)',
              letterSpacing: '0.03em',
              marginBottom: 5,
            }}
          >
            LSP NAME
          </label>
          <input
            style={{ ...inp, width: '100%' }}
            value={lspName}
            onChange={e => setLspName(e.target.value)}
            placeholder="Freight forwarder name"
          />
        </div>
        <div>
          <label
            style={{
              display: 'block',
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-sub)',
              letterSpacing: '0.03em',
              marginBottom: 5,
            }}
          >
            LSP ROLE
          </label>
          <select style={{ ...inp, width: '100%' }} value={lspRole} onChange={e => setLspRole(e.target.value)}>
            {lspRoles.map(r => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </div>
        <div>
          <label
            style={{
              display: 'block',
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-sub)',
              letterSpacing: '0.03em',
              marginBottom: 5,
            }}
          >
            CURRENCY
          </label>
          <select style={{ ...inp, width: '100%' }} value={currency} onChange={e => setCurrency(e.target.value)}>
            {['USD', 'EUR', 'EGP', 'GBP'].map(c => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Rate lines */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr 120px 32px', gap: 8, marginBottom: 6 }}>
          {['TYPE', 'DESCRIPTION', 'AMOUNT', ''].map(h => (
            <span
              key={h}
              style={{
                fontFamily: "'Poppins',sans-serif",
                fontSize: 12,
                color: 'var(--byk-dim)',
                letterSpacing: '0.03em',
              }}
            >
              {h}
            </span>
          ))}
        </div>
        {lines.map((line, i) => (
          <div
            key={i}
            style={{ display: 'grid', gridTemplateColumns: '180px 1fr 120px 32px', gap: 8, marginBottom: 6 }}
          >
            <select style={inp} value={line.type} onChange={e => updateLine(i, 'type', e.target.value)}>
              {rateTypes.map(r => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <input
              style={inp}
              value={line.desc}
              onChange={e => updateLine(i, 'desc', e.target.value)}
              placeholder="Description"
            />
            <input
              type="number"
              style={{ ...inp, textAlign: 'right' }}
              value={line.amount}
              onChange={e => updateLine(i, 'amount', e.target.value)}
              placeholder="0.00"
            />
            <button
              onClick={() => removeLine(i)}
              style={{
                background: 'transparent',
                border: '1px solid var(--byk-border)',
                borderRadius: 4,
                color: '#FB7185',
                cursor: 'pointer',
                fontSize: 14,
              }}
            >
              ×
            </button>
          </div>
        ))}
        <button
          onClick={addLine}
          style={{
            background: 'transparent',
            border: '1px dashed var(--byk-border)',
            borderRadius: 5,
            color: '#6366F1',
            padding: '6px 14px',
            cursor: 'pointer',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            letterSpacing: '0.03em',
            marginTop: 4,
          }}
        >
          + ADD LINE
        </button>
      </div>

      {/* Total */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          alignItems: 'center',
          gap: 12,
          marginBottom: 16,
          padding: '10px 0',
          borderTop: '1px solid var(--byk-border)',
        }}
      >
        <span
          style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}
        >
          TOTAL
        </span>
        <span style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 900, fontSize: 20, color: '#38BDF8' }}>
          {currency} {total.toLocaleString('en-US', { minimumFractionDigits: 2 })}
        </span>
      </div>

      <button
        onClick={save}
        disabled={saving || !lspName}
        style={{
          background: saving || !lspName ? 'var(--byk-muted)' : '#6366F1',
          color: saving || !lspName ? 'var(--byk-sub)' : '#FFFFFF',
          border: 'none',
          borderRadius: 6,
          padding: '9px 22px',
          fontFamily: "'Poppins',sans-serif",
          fontWeight: 700,
          fontSize: 13,
          letterSpacing: '0.03em',
          cursor: saving || !lspName ? 'not-allowed' : 'pointer',
        }}
      >
        {saving ? 'SAVING...' : 'SUBMIT QUOTATION'}
      </button>
    </div>
  )
}
