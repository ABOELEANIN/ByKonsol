'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { saveBlCheck } from '../data/checks'
import { useRouter } from 'next/navigation'

const BL_SECTIONS = [
  {
    section: 'SHIPPER & CONSIGNEE',
    checks: [
      { key: 'shipper_name', label: 'Shipper name matches contract' },
      { key: 'consignee_name', label: 'Consignee name & address correct' },
      { key: 'notify_party', label: 'Notify party correct' },
    ],
  },
  {
    section: 'VESSEL & VOYAGE',
    checks: [
      { key: 'vessel_name', label: 'Vessel name correct' },
      { key: 'voyage_no', label: 'Voyage number correct' },
      { key: 'flag', label: 'Flag of vessel correct' },
    ],
  },
  {
    section: 'PORT DETAILS',
    checks: [
      { key: 'port_of_loading', label: 'Port of loading correct' },
      { key: 'port_of_discharge', label: 'Port of discharge correct' },
      { key: 'place_of_delivery', label: 'Place of delivery correct' },
    ],
  },
  {
    section: 'CARGO DETAILS',
    checks: [
      { key: 'commodity_desc', label: 'Commodity description matches L/C' },
      { key: 'hs_code', label: 'HS code correct' },
      { key: 'marks_numbers', label: 'Marks & numbers match' },
    ],
  },
  {
    section: 'QUANTITIES',
    checks: [
      { key: 'number_of_packages', label: 'Number of packages correct' },
      { key: 'gross_weight', label: 'Gross weight within tolerance (±5%)' },
      { key: 'cbm', label: 'CBM correct' },
    ],
  },
  {
    section: 'DATES',
    checks: [
      { key: 'on_board_date', label: 'On-board / shipped date correct' },
      { key: 'bl_date', label: 'B/L date within L/C validity' },
      { key: 'expiry_date', label: 'L/C expiry not exceeded' },
    ],
  },
  {
    section: 'B/L CONDITIONS',
    checks: [
      { key: 'bl_type', label: 'B/L type (OBL/SWB/TELEX) matches instruction' },
      { key: 'freight_terms', label: 'Freight terms (Prepaid/Collect) correct' },
      { key: 'clauses', label: 'No adverse clauses on B/L' },
    ],
  },
]

function SaveButton({ saving, save }: { saving: boolean; save: () => void }) {
  return (
    <button
      onClick={save}
      disabled={saving}
      style={{
        background: saving ? 'var(--byk-muted)' : '#38BDF8',
        color: 'var(--byk-bg)',
        border: 'none',
        borderRadius: 6,
        padding: '10px 24px',
        fontFamily: "'Poppins',sans-serif",
        fontWeight: 700,
        fontSize: 13,
        letterSpacing: '0.03em',
        cursor: saving ? 'not-allowed' : 'pointer',
      }}
    >
      {saving ? 'SAVING...' : 'SAVE B/L CHECK'}
    </button>
  )
}

/** Why a save did not work; no line back means that it was not allowed */
const whyNot = (error: unknown, saved: unknown[] | null) =>
  error ? errorText(error) : saved?.length ? '' : 'Not saved'

/** One line to check: the box, the words and the keyboard tick it */
function CheckLine({ label, on, onTick }: { label: string; on: boolean; onTick: () => void }) {
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '8px 0',
        borderBottom: '1px solid var(--byk-bg)',
        cursor: 'pointer',
      }}
    >
      <span style={{ position: 'relative', width: 18, height: 18, flexShrink: 0 }}>
        <input
          type="checkbox"
          checked={on}
          onChange={onTick}
          style={{
            appearance: 'none',
            boxSizing: 'border-box',
            display: 'block',
            margin: 0,
            padding: 0,
            width: 18,
            height: 18,
            borderRadius: 4,
            border: `1px solid ${on ? '#22C55E' : 'var(--byk-border)'}`,
            background: on ? '#22C55E22' : 'var(--byk-bg)',
            cursor: 'pointer',
            transition: 'all 0.15s',
          }}
        />
        {on && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              color: '#22C55E',
              fontSize: 13,
              lineHeight: 1,
            }}
          >
            ✓
          </span>
        )}
      </span>
      <span
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontSize: 14,
          color: on ? 'var(--byk-sub)' : 'var(--byk-text)',
          textDecoration: on ? 'line-through' : 'none',
          transition: 'all 0.15s',
        }}
      >
        {label}
      </span>
    </label>
  )
}

export default function BLCheckForm({
  shipmentId,
  tenantId,
  existing,
}: {
  shipmentId: string
  tenantId: string
  existing: { id?: string; checks?: Record<string, boolean> | null; discrepancy_notes?: string | null } | null
}) {
  const router = useRouter()
  const initValues = () => {
    const v: Record<string, boolean> = {}
    BL_SECTIONS.forEach(s =>
      s.checks.forEach(c => {
        v[c.key] = existing?.checks?.[c.key] ?? false
      }),
    )
    return v
  }
  const [values, setValues] = useState<Record<string, boolean>>(initValues)
  const [remarks, setRemarks] = useState(existing?.discrepancy_notes ?? '')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState('')

  async function save() {
    setSaving(true)
    const supabase = createClient()
    // public.bl_checks: the 21 ticks go in checks (jsonb), the remarks in discrepancy_notes
    const payload = {
      shipment_id: shipmentId,
      tenant_id: tenantId,
      checks: values,
      discrepancy_notes: remarks,
      checked_at: new Date().toISOString(),
    }
    const { data, error } = await saveBlCheck(supabase, existing?.id, payload)
    setFailed(whyNot(error, data))
    if (!error) router.refresh()
    setSaving(false)
  }

  const all = Object.values(values)
  const passed = all.filter(Boolean).length
  const pct = all.length ? Math.round((passed / all.length) * 100) : 0

  return (
    <div>
      {/* Score bar */}
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          padding: '20px 24px',
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 20,
        }}
      >
        <div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
              marginBottom: 6,
            }}
          >
            COMPLIANCE SCORE
          </div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 900,
              fontSize: 36,
              color: pct === 100 ? '#22C55E' : pct >= 80 ? '#38BDF8' : '#FB7185',
            }}
          >
            {pct}%
          </div>
          <div style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-sub)', marginTop: 4 }}>
            {passed}/{all.length} CHECKS PASSED
          </div>
        </div>
        <div style={{ flex: 1, height: 6, background: 'var(--byk-bg)', borderRadius: 3, overflow: 'hidden' }}>
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              background: pct === 100 ? '#22C55E' : 'linear-gradient(90deg,#38BDF8,#6366F1)',
              transition: 'width 0.3s',
            }}
          />
        </div>
      </div>

      {/* Sections */}
      {BL_SECTIONS.map(section => (
        <div
          key={section.section}
          style={{
            background: 'var(--byk-surface)',
            border: '1px solid var(--byk-border)',
            borderRadius: 10,
            padding: '16px 20px',
            marginBottom: 12,
          }}
        >
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 12,
              color: '#6366F1',
              letterSpacing: '0.03em',
              marginBottom: 12,
            }}
          >
            {section.section}
          </div>
          {section.checks.map(check => (
            <CheckLine
              key={check.key}
              label={check.label}
              on={!!values[check.key]}
              onTick={() => setValues(v => ({ ...v, [check.key]: !v[check.key] }))}
            />
          ))}
        </div>
      ))}

      {/* Remarks */}
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          padding: '16px 20px',
          marginBottom: 20,
        }}
      >
        <label
          htmlFor="bl-remarks"
          style={{
            display: 'block',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            color: 'var(--byk-dim)',
            letterSpacing: '0.03em',
            marginBottom: 8,
          }}
        >
          REMARKS / DISCREPANCIES
        </label>
        <textarea
          id="bl-remarks"
          value={remarks}
          onChange={e => setRemarks(e.target.value)}
          placeholder="Note any discrepancies or issues found..."
          style={{
            width: '100%',
            height: 80,
            background: 'var(--byk-bg)',
            border: '1px solid var(--byk-border)',
            borderRadius: 6,
            color: 'var(--byk-text)',
            padding: '10px 12px',
            resize: 'vertical',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 14,
            outline: 'none',
          }}
        />
      </div>

      {failed && (
        <div
          role="alert"
          style={{ fontFamily: "'Poppins',sans-serif", fontSize: 14, color: '#EF4444', marginBottom: 12 }}
        >
          {failed}
        </div>
      )}
      <SaveButton saving={saving} save={save} />
    </div>
  )
}
