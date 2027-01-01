'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { whyNot } from '@/shared/lib/answers'
import { LSP_CHOICES } from '@/shared/lib/lspCategories'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { useToast } from '@/shared/ui/kit'
import { addQuotation } from '../data/quotations'
import { useRouter } from '@/shared/lib/nav'

const rateTypes = [
  'OCEAN_FREIGHT',
  'INLAND_TRANSPORT',
  'CUSTOMS_BROKERAGE',
  'PORT_HANDLING',
  'DOCUMENTATION',
  'INSURANCE',
  'OTHER',
]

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

const fieldTitle: React.CSSProperties = {
  display: 'block',
  fontFamily: "'Poppins',sans-serif",
  fontSize: 12,
  color: 'var(--byk-sub)',
  letterSpacing: '0.03em',
  marginBottom: 5,
}
type Line = { type: string; desc: string; amount: string }

function RateLines({
  lines,
  addLine,
  removeLine,
  updateLine,
}: {
  lines: Line[]
  addLine: () => void
  removeLine: (i: number) => void
  updateLine: (i: number, field: string, val: string) => void
}) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div
        className="byk-line-heads"
        style={{ display: 'grid', gridTemplateColumns: '180px 1fr 120px 32px', gap: 8, marginBottom: 6 }}
      >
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
          className="byk-line"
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
            style={{ ...inp, textAlign: 'end' }}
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
          color: '#4754E8',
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
  )
}

function Total({ currency, total }: { currency: string; total: number }) {
  return (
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
      <span style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 900, fontSize: 20, color: '#129AF1' }}>
        {currency} {total.toLocaleString('en-US', { minimumFractionDigits: 2 })}
      </span>
    </div>
  )
}

export default function QuotationForm({ shipmentId, tenantId }: { shipmentId: string; tenantId: string }) {
  const router = useRouter()
  const [lspName, setLspName] = useState('')
  const [lspRole, setLspRole] = useState(LSP_CHOICES[0].value)
  const [currency, setCurrency] = useState('USD')
  const [lines, setLines] = useState([{ type: 'OCEAN_FREIGHT', desc: '', amount: '' }])
  const [saving, setSaving] = useState(false)
  const { flash, node: toast } = useToast()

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
    // a quotation of nothing would be the cheapest one of the comparison
    if (!(total > 0)) return flash('Enter an amount above 0', false)
    setSaving(true)
    const supabase = createClient()
    const answer = await addQuotation(supabase, {
      shipment_id: shipmentId,
      tenant_id: tenantId,
      lsp_name: lspName,
      lsp_role: lspRole,
      currency,
      rate_lines: lines,
      total_rate: total,
      status: 'PENDING',
      submitted_at: new Date().toISOString(),
    })
    setSaving(false)
    const refused = whyNot(answer)
    if (refused) return flash(refused, false) // what was typed stays
    router.refresh()
    setLspName('')
    setLines([{ type: 'OCEAN_FREIGHT', desc: '', amount: '' }])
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
          <label style={fieldTitle}>LSP NAME</label>
          <input
            style={{ ...inp, width: '100%' }}
            value={lspName}
            onChange={e => setLspName(e.target.value)}
            placeholder="Freight forwarder name"
          />
        </div>
        <div>
          <label style={fieldTitle}>LSP CATEGORY</label>
          <select style={{ ...inp, width: '100%' }} value={lspRole} onChange={e => setLspRole(e.target.value)}>
            {LSP_CHOICES.map(c => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label style={fieldTitle}>CURRENCY</label>
          <CurrencySelect style={{ ...inp, width: '100%' }} value={currency} onChange={setCurrency} />
        </div>
      </div>

      <RateLines {...{ lines, addLine, removeLine, updateLine }} />
      <Total {...{ currency, total }} />
      <button
        onClick={save}
        disabled={saving || !lspName.trim() || !currency}
        style={{
          background: saving || !lspName ? 'var(--byk-muted)' : '#4754E8',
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
      {toast}
    </div>
  )
}
