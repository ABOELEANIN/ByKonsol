'use client'
// COMPLIANCE settings card (19 Dec 2026): Customs is the base module, switched ON/OFF per company by its
// Logistics Manager. The other compliance modules can only be switched on while Customs is ON.
// Data: public.company_module_settings via fn_modules_get / fn_module_save.
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { C, mono, useToast } from '@/components/ui/kit'

type Mod = { code: string; name: string; enabled: boolean; base: boolean; group: number | null }

/** Sidebar / pages: is Customs switched on for the signed-in company? */
export function useCustomsOn() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let off = false
    const read = () =>
      createClient()
        .rpc('fn_modules_get', { p_company: null })
        .then(({ data }) => {
          if (off || !data) return
          setOn(!!(data.modules || []).find((m: Mod) => m.code === 'CST' && m.enabled))
        })
    read()
    window.addEventListener('byk-modules-changed', read)
    return () => {
      off = true
      window.removeEventListener('byk-modules-changed', read)
    }
  }, [])
  return on
}

function Switch({
  on,
  onClick,
  label,
  disabled,
}: {
  on: boolean
  onClick: () => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        background: 'none',
        border: 'none',
        padding: 0,
        cursor: disabled ? 'not-allowed' : 'pointer',
        flexShrink: 0,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <span
        style={{
          position: 'relative',
          width: 40,
          height: 22,
          borderRadius: 11,
          background: on ? C.blue : 'var(--byk-border, rgba(255,255,255,0.15))',
          transition: 'background .15s',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: on ? 21 : 3,
            width: 16,
            height: 16,
            borderRadius: 8,
            background: '#fff',
            transition: 'left .15s',
          }}
        />
      </span>
      <span style={{ fontFamily: mono, fontSize: 11, color: on ? C.blue : C.faint, minWidth: 28 }}>
        {on ? 'ON' : 'OFF'}
      </span>
    </button>
  )
}

/** Settings page card. Only the company's Logistics Manager sees it. */
export default function ComplianceSettings() {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [mods, setMods] = useState<Mod[] | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState('')
  useEffect(() => {
    supabase.rpc('fn_modules_get', { p_company: null }).then(({ data }) => {
      if (!data) return
      setMods(data.modules || [])
      setCanEdit(!!data.can_edit)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!canEdit || !mods) return null
  const cst = mods.find(m => m.base)
  const cstOn = !!cst?.enabled
  async function flip(m: Mod) {
    if (!m.base && !cstOn) {
      flash('Switch on Customs first: the other compliance modules are built on it', false)
      return
    }
    setBusy(m.code)
    const { data, error } = await supabase.rpc('fn_module_save', { p_code: m.code, p_on: !m.enabled })
    setBusy('')
    if (error) {
      flash(error.message, false)
      return
    }
    setMods(data.modules || [])
    window.dispatchEvent(new Event('byk-modules-changed'))
    flash('Saved')
  }
  const pop = "'Poppins',sans-serif"
  const card: React.CSSProperties = {
    marginBottom: 24,
    background: 'var(--byk-surface)',
    border: '1px solid var(--byk-border)',
    borderRadius: 10,
    overflow: 'hidden',
  }
  const cardHeader: React.CSSProperties = {
    padding: '12px 20px',
    background: 'var(--byk-bg)',
    borderBottom: '1px solid var(--byk-border)',
    fontFamily: pop,
    fontWeight: 700,
    fontSize: 13,
    color: 'var(--byk-sub)',
    letterSpacing: '0.03em',
  }
  const row = (m: Mod) => {
    const dim = !m.base && !cstOn
    return (
      <div key={m.code} style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 10 }}>
        <Switch on={m.enabled} onClick={() => flip(m)} label={m.name} disabled={busy !== '' || dim} />
        <span style={{ fontFamily: mono, fontSize: 11, color: dim ? 'var(--byk-dim)' : C.blue, minWidth: 34 }}>
          {m.code}
        </span>
        <span style={{ fontFamily: pop, fontSize: 13, color: dim ? 'var(--byk-dim)' : 'var(--byk-text)' }}>
          {m.name}
        </span>
      </div>
    )
  }
  const g = (n: number) => mods.filter(m => !m.base && m.group === n)
  return (
    <div style={{ display: 'contents' }}>
      <div style={card}>
        <div style={cardHeader}>COMPLIANCE</div>
        <div
          style={{
            padding: '12px 20px',
            borderBottom: '1px solid var(--byk-border)',
            fontFamily: pop,
            fontSize: 12,
            color: 'var(--byk-dim)',
          }}
        >
          Customs is the base of every compliance module. Switch it on first; the modules below open when it is on.
          Applies to every user of the company.
        </div>
        {cst && <div style={{ padding: '14px 20px 6px', borderBottom: '1px solid var(--byk-border)' }}>{row(cst)}</div>}
        {[1, 2].map(
          n =>
            g(n).length > 0 && (
              <div
                key={n}
                style={{
                  padding: '14px 20px 6px',
                  borderBottom: n === 1 ? '1px solid var(--byk-border)' : 'none',
                  marginLeft: 16,
                }}
              >
                {g(n).map(row)}
              </div>
            ),
        )}
        {mods.filter(m => !m.base && m.group == null).length > 0 && (
          <div style={{ padding: '14px 20px 6px', marginLeft: 16 }}>
            {mods.filter(m => !m.base && m.group == null).map(row)}
          </div>
        )}
        {node}
      </div>
    </div>
  )
}
