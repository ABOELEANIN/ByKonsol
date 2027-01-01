'use client'
// The card MODULE SETTINGS with the groups LOGISTICS, CUSTOMS, COMPLIANCE and FINANCE MODULES (docs/adr/0128): the Logistics Manager
// switches the modules of the organization on and off (docs/adr/0082). FIN, FOU, LIN and LOU work alone, Customs, compliance and finance need all four, and only the customs modules need Customs (docs/adr/0127).
// Data: public.organization_module_settings via fn_modules_get / fn_module_save.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { moduleSave, modulesGet } from '../data/customs'
import { missingFor, shownOf } from '../lib/modules'
import type { Answer, Level, Mod, Open } from '../lib/modules'
import { Btn, C, mono, useToast, Switch } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { inGroups, type ModuleGroup } from '@/shared/lib/moduleGroups'
import { ModuleGroupTitle } from '@/shared/ui/ModuleGroupTitle'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard, SettingsGroups } from '@/shared/ui/SettingsCard'

const pop = "'Poppins',sans-serif"

/** The modules of an organization and the switch of each */
export function useModules(company?: string) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [busy, setBusy] = useState('')
  const [why, setWhy] = useState('')
  /** A module that needs others which are off: the person says whether to switch them on too */
  const [ask, setAsk] = useState<{ m: Mod; missing: string[] } | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  const load = useCallback(async () => {
    const got = await modulesGet(supabase, { p_company: company ?? null })
    setWhy(unread(got))
    if (got.data) setAnswer(got.data as Answer)
  }, [company, supabase])
  useEffect(() => {
    void load()
  }, [load])
  /** What came back after a change; the other card and the side menu hear of it */
  function changed(now: Answer) {
    setAnswer(now)
    setOpen(now.open ?? null)
    if (now.open) return
    window.dispatchEvent(new Event('byk-modules-changed'))
    flash('Saved')
  }
  async function save(m: Mod, withNeeds: boolean) {
    setAsk(null)
    setOpen(null)
    setBusy(m.code)
    const { data, error } = await moduleSave(supabase, {
      ...{ p_code: m.code, p_on: !m.enabled, p_company: company },
      ...(withNeeds && { p_with_needs: true }),
    })
    setBusy('')
    if (error) return flash(error.message, false)
    changed(data as Answer)
  }
  function flip(m: Mod) {
    const missing = missingFor(m, answer)
    if (!missing.length) return void save(m, false)
    setOpen(null)
    setAsk({ m, missing })
  }
  return {
    ...shownOf(answer),
    ...{ busy, why, load, flip, save, node },
    ...{ ask, dropAsk: () => setAsk(null), open },
  }
}
type Modules = ReturnType<typeof useModules>

const LEVELS: Record<Level, string> = {
  CORE: 'Core for this company',
  CONDITIONAL: 'When the company needs it',
  OUTSIDE: 'Not usual for this company',
}
/** What an organization has to finish before the module can be switched off */
const WORK: Record<string, string> = {
  ...{ REQUESTS: 'Shipping requests', SHIPMENTS: 'Shipments', DECLARATIONS: 'Customs declarations' },
  ...{ CUSTOMS_FILES: 'Customs files', GUARANTEES: 'Guarantees', CLAIMS: 'Claims', SETTLEMENTS: 'Settlements' },
  ...{ DUTIES: 'Duties and taxes that are owed or suspended', LOTS: 'Goods under customs control' },
  ...{
    MACHINES: 'Machinery released temporarily',
    FILE_GOODS: 'Goods of customs files that are still open',
    ZONE_ORDERS: 'Production orders in a zone',
    PERIODS: 'Open periods',
  },
  ...{ ADJUSTMENTS: 'Landed cost adjustments', PROOFS: 'Proofs of origin in draft' },
  ...{ APPLICATIONS: 'Applications without an answer', DISPUTES: 'Disputes' },
}
const told = {
  ...{ fontFamily: pop, fontSize: 13, lineHeight: 1.6, color: 'var(--byk-text)', marginBottom: 14 },
  ...{ border: `1px solid ${C.amber}`, borderRadius: 6, padding: '10px 14px' },
}

function NeedsMore({ a }: { a: Modules }) {
  if (!a.ask) return null
  const { m, missing } = a.ask
  return (
    <div role="alert" style={told}>
      <div>{`${m.code} also needs ${missing.join(', ')}. Switch them on too?`}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
        <Btn small onClick={() => void a.save(m, true)}>
          SWITCH THEM ON
        </Btn>
        <Btn small variant="ghost" onClick={a.dropAsk}>
          CANCEL
        </Btn>
      </div>
    </div>
  )
}
function StillOpen({ open }: { open: Open }) {
  return (
    <div role="alert" style={told}>
      <div>{`${open.code} stays on until this work is finished or cancelled:`}</div>
      <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
        {open.work.map(w => (
          <li key={w.kind}>
            <span>{WORK[w.kind] ?? w.kind}</span>
            <span translate="no">{` (${w.n}): ${w.refs}${w.n > 10 ? ', …' : ''}`}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Said under a module: how well it fits the company, or that a zone needs no shipments inside the mainland */
const saidOf = (m: Mod, zoned: boolean) => {
  if (m.level) return LEVELS[m.level]
  return zoned && ['LIN', 'LOU'].includes(m.code)
    ? 'Only for your sites on the mainland: goods to and from your zone are FIN and FOU.'
    : null
}

/** Every export needs EXF: it is on as long as Customs is on */
const isPart = (m: Mod) => m.code === 'EXF'
const PART = 'Part of Customs: on as long as Customs is on'

function ModuleRow({ m, a }: { m: Mod; a: Modules }) {
  const said = isPart(m) ? PART : saidOf(m, a.zoned)
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 10 }}>
        <Switch
          on={m.enabled}
          onClick={() => a.flip(m)}
          label={m.name}
          disabled={a.busy !== '' || !a.canEdit || isPart(m)}
        />
        <span translate="no" style={{ fontFamily: mono, fontSize: 11, color: C.blue, minWidth: 34 }}>
          {m.code}
        </span>
        <span style={{ fontFamily: pop, fontSize: 13, color: 'var(--byk-text)', flex: '1 1 180px' }}>
          <span>{m.name}</span>
          {said && <span style={{ display: 'block', fontSize: 12, color: 'var(--byk-dim)' }}>{said}</span>}
        </span>
      </div>
      {a.ask?.m.code === m.code && <NeedsMore a={a} />}
      {a.open?.code === m.code && <StillOpen open={a.open} />}
    </>
  )
}

const LINE = '1px solid var(--byk-border)'
const rowsBox = { padding: '14px 20px 6px', borderBottom: LINE }
const Rows = ({ rows, a }: { rows: Mod[]; a: Modules }) => rows.map(m => <ModuleRow key={m.code} m={m} a={a} />)

/** Every switch in one list, under the titles of the four groups (docs/adr/0120) */
export function ModuleSwitches({ a }: { a: Modules }) {
  return inGroups([...a.flows, ...(a.mods || [])]).map(({ group, rows }) => (
    <div key={group.code} role="group" aria-label={group.title} style={rowsBox}>
      <ModuleGroupTitle group={group} />
      <Rows rows={rows} a={a} />
    </div>
  ))
}

const about = {
  ...{ padding: '12px 20px', borderBottom: LINE },
  ...{ fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' },
}
const WITHOUT_CUSTOMS =
  'These modules need all four logistics modules and work with or without Customs. Without it, Logistics types the released export declaration on the shipment, and imports count from the GRN. What a module needs is switched on with it. Applies to every user of the organization.'
/** Each group in the card, with an address of its own (`/settings?open=<id>`) */
const GROUPS: Record<
  ModuleGroup['code'],
  { id: string; icon: Parameters<typeof SettingsCard>[0]['icon']; about: string }
> = {
  LOG: {
    ...{ id: 'logistics-modules', icon: 'module-log' },
    about:
      'Each module works alone, and at least one stays on. Customs, compliance and finance modules need all four. A module with open work cannot be switched off.',
  },
  CST: {
    ...{ id: 'customs-modules', icon: 'module-cst' },
    about:
      'Customs is the base of the customs modules, and it needs all four logistics modules. What a module needs is switched on with it. Applies to every user of the organization.',
  },
  CMP: { id: 'compliance', icon: 'compliance-settings', about: WITHOUT_CUSTOMS },
  FNC: { id: 'finance-modules', icon: 'my-finances', about: WITHOUT_CUSTOMS },
}
const GROUP_IDS = Object.values(GROUPS).map(g => g.id)

/** Settings page: one card with the groups of modules. Only the organization's Logistics Manager sees it, and the Portal Super
 *  Admin for the `company` they picked. */
export default function ModuleSettings({ company }: { company?: string }) {
  const a = useModules(company)
  if (a.why && !a.mods) return <NoAnswer why={a.why} again={() => void a.load()} />
  if (!a.canEdit || !a.mods) return null
  return (
    <SettingsCard id="modules" icon="logistics-modules-settings" title="MODULE SETTINGS" holds={GROUP_IDS}>
      <div style={{ ...about, borderBottom: 'none' }}>
        The modules of the organization stand in four groups. Open a group to switch its modules on and off.
      </div>
      <SettingsGroups>
        {inGroups([...a.flows, ...a.mods]).map(({ group, rows }) => (
          <SettingsCard
            key={group.code}
            id={GROUPS[group.code].id}
            icon={GROUPS[group.code].icon}
            title={group.title}
            inside
          >
            <div style={about}>{GROUPS[group.code].about}</div>
            <div style={{ ...rowsBox, borderBottom: 'none' }}>
              <Rows rows={rows} a={a} />
            </div>
          </SettingsCard>
        ))}
      </SettingsGroups>
      {a.node}
    </SettingsCard>
  )
}
