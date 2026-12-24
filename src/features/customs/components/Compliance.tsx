'use client'
// COMPLIANCE settings card (19 Dec 2026): Customs is the base module, switched ON/OFF per company by its
// Logistics Manager. The other compliance modules can only be switched on while Customs is ON.
// Data: public.organization_module_settings via fn_modules_get / fn_module_save.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { moduleSave, modulesGet } from '../data/customs'
import { C, mono, useToast, Switch } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'

type Mod = { code: string; name: string; enabled: boolean; base: boolean; group: number | null }

/** Sidebar / pages: is Customs switched on for the signed-in company? */
export function useCustomsOn() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let off = false
    const read = () =>
      modulesGet(createClient(), { p_company: null }).then(({ data }) => {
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

/** Settings page card. Only the organization's Logistics Manager sees it, and the Portal Super Admin for the `company` they picked. */
export default function ComplianceSettings({ company }: { company?: string }) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [mods, setMods] = useState<Mod[] | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState('')
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const answer = await modulesGet(supabase, { p_company: company ?? null })
    setWhy(unread(answer))
    if (!answer.data) return
    setMods(answer.data.modules || [])
    setCanEdit(!!answer.data.can_edit)
  }, [company, supabase])
  useEffect(() => {
    void load()
  }, [load])
  if (why && !mods) return <NoAnswer why={why} again={() => void load()} />
  if (!canEdit || !mods) return null
  const cst = mods.find(m => m.base)
  const cstOn = !!cst?.enabled
  async function flip(m: Mod) {
    if (!m.base && !cstOn) {
      flash('Switch on Customs first: the other compliance modules are built on it', false)
      return
    }
    setBusy(m.code)
    const { data, error } = await moduleSave(supabase, { p_code: m.code, p_on: !m.enabled, p_company: company })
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
          Applies to every user of the organization.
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
