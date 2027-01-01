'use client'
// USER MODULE SETTINGS card: which modules each person uses. The Logistics Manager chooses for the users of the own organization,
// the Logistics Director for the own organizations, the Portal Super Admin and the Portal Admin for every organization.
// Data: public.user_module_settings via fn_user_modules_get / fn_user_module_save.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unread } from '@/shared/lib/answers'
import { inGroups } from '@/shared/lib/moduleGroups'
import { roleLabel } from '@/shared/lib/roleLabel'
import { PlusBox } from '@/shared/ui/Collapse'
import { C, Empty, Field, Select, Switch, mono, useToast } from '@/shared/ui/kit'
import { ModuleGroupTitle } from '@/shared/ui/ModuleGroupTitle'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { userModuleSave, userModulesGet } from '../data/features'

type Mod = { code: string; name: string; family: string }
type User = { id: string; name: string; role: string; off: string[]; open: string[] }
type Answer = {
  can_edit: boolean
  organizations: { id: string; name: string }[]
  organization: string | null
  modules: Mod[]
  users: User[]
}

const line = '1px solid var(--byk-border)'
const text = { fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-text)' }
const note = { ...text, fontSize: 12, color: 'var(--byk-dim)' }

function useUserModules(company?: string) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [data, setData] = useState<Answer | null>(null)
  const [organization, setOrganization] = useState(company)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const answer = await userModulesGet(supabase, { p_company: organization ?? null })
    setWhy(unread(answer))
    if (answer.data) setData(answer.data as Answer)
  }, [organization, supabase])
  useEffect(() => {
    void load()
  }, [load])
  const flip = async (u: User, m: Mod) => {
    const on = u.off.includes(m.code)
    setBusy(true)
    const { data: next, error } = await userModuleSave(supabase, { p_user: u.id, p_code: m.code, p_on: on })
    setBusy(false)
    if (error) return flash(error.message, false)
    setData(next as Answer)
    flash(!on && u.open.includes(m.code) ? 'Saved. Steps of this module are still assigned to this person.' : 'Saved')
  }
  return { data, setOrganization, busy, why, load, flip, node }
}
type Model = ReturnType<typeof useUserModules>

/** The switches of one person. The customs, compliance and finance modules are built on Customs: without it they are off too. */
function Switches({ m, u, modules }: { m: Model; u: User; modules: Mod[] }) {
  const customs = !u.off.includes('CST')
  return (
    <div style={{ paddingBlock: '4px 6px', paddingInline: '46px 20px' }}>
      {inGroups(modules).map(({ group, rows }) => (
        <div key={group.code} role="group" aria-label={group.title}>
          <ModuleGroupTitle group={group} />
          {rows.map(x => {
            const dim = x.family === 'COMPLIANCE' && x.code !== 'CST' && !customs
            return (
              <div key={x.code} style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 10 }}>
                <Switch
                  on={!dim && !u.off.includes(x.code)}
                  onClick={() => void m.flip(u, x)}
                  label={`${x.name}, ${u.name}`}
                  disabled={m.busy || dim}
                />
                <span style={{ fontFamily: mono, fontSize: 11, color: dim ? 'var(--byk-dim)' : C.blue, minWidth: 34 }}>
                  {x.code}
                </span>
                <span style={{ ...text, color: dim ? 'var(--byk-dim)' : 'var(--byk-text)' }}>{x.name}</span>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function Person({ m, u, modules }: { m: Model; u: User; modules: Mod[] }) {
  const [open, setOpen] = useState(false)
  const off = modules.filter(x => u.off.includes(x.code))
  return (
    <div style={{ borderBottom: line }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{
          ...text,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          width: '100%',
          padding: '10px 20px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'start',
        }}
      >
        <PlusBox open={open} />
        <span translate="no" style={{ fontWeight: 600 }}>
          {u.name}
        </span>
        <span style={note}>{roleLabel(u.role)}</span>
        <span style={{ flex: 1 }} />
        {off.length === 0 ? (
          <span style={note}>ALL MODULES</span>
        ) : (
          <span style={{ ...note, color: C.amber }}>
            <span>OFF</span>: <span translate="no">{off.map(x => x.code).join(', ')}</span>
          </span>
        )}
      </button>
      {open && <Switches m={m} u={u} modules={modules} />}
    </div>
  )
}

/** Settings page card, only for who may choose. `company` = the organization that is picked on the page. */
export default function UserModuleSettings({ company }: { company?: string }) {
  const m = useUserModules(company)
  const { data } = m
  if (m.why && !data) return <NoAnswer why={m.why} again={() => void m.load()} />
  if (!data?.can_edit) return null
  return (
    <SettingsCard id="user-modules" icon="user-module-settings" title="USER MODULE SETTINGS">
      <div style={{ ...note, padding: '12px 20px', borderBottom: line }}>
        Choose which modules each user works with. A module that is off disappears for that user: menu, processes,
        shipments and steps. Nothing is deleted.
      </div>
      {m.why && <NoAnswer why={m.why} again={() => void m.load()} />}
      {data.organizations.length > 1 && (
        <div style={{ padding: '12px 20px', borderBottom: line }}>
          <Field label="ORGANIZATION">
            <Select
              value={data.organization || ''}
              onChange={m.setOrganization}
              options={data.organizations.map(o => ({ value: o.id, label: o.name }))}
            />
          </Field>
        </div>
      )}
      {data.users.length === 0 && <Empty>NO USERS YET</Empty>}
      {data.users.map(u => (
        <Person key={u.id} m={m} u={u} modules={data.modules} />
      ))}
      {m.node}
    </SettingsCard>
  )
}
