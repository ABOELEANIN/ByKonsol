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
import { SettingsCard } from '@/shared/ui/SettingsCard'

const pop = "'Poppins',sans-serif"
type Mod = { code: string; name: string; enabled: boolean; base: boolean; group: number | null }

/** Sidebar / pages: is Customs switched on for the signed-in company? */
export function useCustomsOn() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let off = false
    const read = () =>
      modulesGet(createClient(), { p_company: null }).then(({ data }) => {
        if (off || !data) return
        setOn(
          !(data.off || []).includes('CST') && !!(data.modules || []).find((m: Mod) => m.code === 'CST' && m.enabled),
        )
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

/** The modules of an organization and the switch of each: Customs first, the others only while it is on. */
export function useModules(company?: string) {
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
  const cstOn = !!mods?.find(m => m.base)?.enabled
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
  return { mods, canEdit, busy, why, load, cstOn, flip, node }
}
type Modules = ReturnType<typeof useModules>

function ModuleRow({ m, a: { cstOn, canEdit, busy, flip } }: { m: Mod; a: Modules }) {
  const dim = !m.base && !cstOn
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 10 }}>
      <Switch on={m.enabled} onClick={() => flip(m)} label={m.name} disabled={busy !== '' || dim || !canEdit} />
      <span style={{ fontFamily: mono, fontSize: 11, color: dim ? 'var(--byk-dim)' : C.blue, minWidth: 34 }}>
        {m.code}
      </span>
      <span style={{ fontFamily: pop, fontSize: 13, color: dim ? 'var(--byk-dim)' : 'var(--byk-text)' }}>{m.name}</span>
    </div>
  )
}

const LINE = '1px solid var(--byk-border)'
/** The switches: the base module, then its groups. */
export function ModuleSwitches({ a }: { a: Modules }) {
  const mods = a.mods || []
  const groups = [mods.filter(m => m.base), ...[1, 2, null].map(n => mods.filter(m => !m.base && m.group === n))]
  return groups.map(
    (rows, i) =>
      rows.length > 0 && (
        <div
          key={i}
          style={{
            padding: '14px 20px 6px',
            borderBottom: i < 2 ? LINE : 'none',
            marginInlineStart: i ? 16 : undefined,
          }}
        >
          {rows.map(m => (
            <ModuleRow key={m.code} m={m} a={a} />
          ))}
        </div>
      ),
  )
}

/** Settings page card. Only the organization's Logistics Manager sees it, and the Portal Super Admin for the `company` they picked. */
export default function ComplianceSettings({ company }: { company?: string }) {
  const a = useModules(company)
  if (a.why && !a.mods) return <NoAnswer why={a.why} again={() => void a.load()} />
  if (!a.canEdit || !a.mods) return null
  return (
    <SettingsCard id="compliance" icon="compliance-settings" title="COMPLIANCE SETTINGS">
      <div style={{ padding: '12px 20px', borderBottom: LINE, fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' }}>
        Customs is the base of every compliance module. Switch it on first; the modules below open when it is on.
        Applies to every user of the organization.
      </div>
      <ModuleSwitches a={a} />
      {a.node}
    </SettingsCard>
  )
}
