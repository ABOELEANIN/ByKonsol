'use client'
// LOGISTICS MODULES and COMPLIANCE SETTINGS cards: the Logistics Manager switches the modules of the organization on and off
// (docs/adr/0082). FIN, FOU, LIN and LOU work alone, Customs needs all four, the other compliance modules need Customs and the four.
// Data: public.organization_module_settings via fn_modules_get / fn_module_save.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { moduleSave, modulesGet, regimeSave } from '../data/customs'
import { choiceOf, inZone, missingFor, sameChoice, shownOf } from '../lib/modules'
import type { Answer, Level, Mod, Open, Regime } from '../lib/modules'
import { useRegimes } from '@/features/company/regimes'
import { Btn, C, Field, Input, Select, mono, useToast, Switch } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'

const pop = "'Poppins',sans-serif"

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

const CHANGED = 'byk-modules-changed'
/** The modules of an organization and the switch of each. Two cards show them, so a change of one reaches the other. */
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
  useEffect(() => {
    const take = (e: Event) => {
      const said = (e as CustomEvent<{ company?: string; now: Answer } | null>).detail
      if (said && said.company === company) setAnswer(said.now)
    }
    window.addEventListener(CHANGED, take)
    return () => window.removeEventListener(CHANGED, take)
  }, [company])

  /** What came back after a change; the other card and the side menu hear of it */
  function changed(now: Answer) {
    setAnswer(now)
    setOpen(now.open ?? null)
    if (now.open) return
    window.dispatchEvent(new CustomEvent(CHANGED, { detail: { company, now } }))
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
  async function saveRegime(code: string, zone: string, licence: string) {
    setBusy('regime')
    const { data, error } = await regimeSave(supabase, {
      ...{ p_company: company ?? null, p_regime: code },
      ...{ p_zone: zone, p_licence: licence },
    })
    setBusy('')
    if (error) return flash(error.message, false)
    changed(data as Answer)
  }
  return {
    ...shownOf(answer),
    ...{ busy, why, load, flip, save, saveRegime, node },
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

function ModuleRow({ m, a }: { m: Mod; a: Modules }) {
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 10 }}>
        <Switch on={m.enabled} onClick={() => a.flip(m)} label={m.name} disabled={a.busy !== '' || !a.canEdit} />
        <span translate="no" style={{ fontFamily: mono, fontSize: 11, color: C.blue, minWidth: 34 }}>
          {m.code}
        </span>
        <span style={{ fontFamily: pop, fontSize: 13, color: 'var(--byk-text)', flex: '1 1 180px' }}>
          <span>{m.name}</span>
          {m.level && (
            <span style={{ display: 'block', fontSize: 12, color: 'var(--byk-dim)' }}>{LEVELS[m.level]}</span>
          )}
        </span>
      </div>
      {a.ask?.m.code === m.code && <NeedsMore a={a} />}
      {a.open?.code === m.code && <StillOpen open={a.open} />}
    </>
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

/** The four kinds of shipment */
export function FlowSwitches({ a }: { a: Modules }) {
  return (
    <div style={{ padding: '14px 20px 6px', borderBottom: LINE }}>
      {a.flows.map(m => (
        <ModuleRow key={m.code} m={m} a={a} />
      ))}
    </div>
  )
}

/** Under which law and in which kind of place the company works */
function RegimeForm({ a, now }: { a: Modules; now: Regime }) {
  const regimes = useRegimes()
  const [is, setIs] = useState(choiceOf(now))
  const set = (more: Partial<typeof is>) => setIs({ ...is, ...more })
  return (
    <div style={{ padding: '14px 20px 18px', display: 'grid', gap: 12 }}>
      <Field label="OPERATING REGIME">
        <Select
          value={is.code}
          onChange={code => set({ code })}
          aria-label="OPERATING REGIME"
          placeholder="— select —"
          options={regimes.map(r => ({ value: r.code, label: `${r.code} · ${r.name}` }))}
        />
      </Field>
      {inZone(is.code, regimes) && (
        <>
          <Field label="NAME OF THE ZONE" required>
            <Input value={is.zone} maxLength={200} onChange={e => set({ zone: e.target.value })} />
          </Field>
          <Field label="LICENCE NUMBER">
            <Input value={is.licence} maxLength={100} onChange={e => set({ licence: e.target.value })} />
          </Field>
        </>
      )}
      <div>
        <Btn
          small
          disabled={sameChoice(is, now) || a.busy !== ''}
          onClick={() => void a.saveRegime(is.code, is.zone, is.licence)}
        >
          SAVE
        </Btn>
      </div>
    </div>
  )
}

const about = {
  ...{ padding: '12px 20px', borderBottom: LINE },
  ...{ fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' },
}
/** Settings page card: which kinds of shipment the organization works with. Seen by the same people as the compliance modules. */
export function LogisticsSettings({ company }: { company?: string }) {
  const a = useModules(company)
  if (a.why && !a.mods) return <NoAnswer why={a.why} again={() => void a.load()} />
  if (!a.canEdit || !a.flows.length) return null
  return (
    <SettingsCard id="logistics-modules" icon="logistics-modules-settings" title="LOGISTICS MODULES">
      <div style={about}>
        Each module works alone, and at least one stays on. Customs and every compliance module need all four. A module
        with open work cannot be switched off.
      </div>
      <FlowSwitches a={a} />
      {a.regime?.egypt && <RegimeForm key={JSON.stringify(a.regime)} a={a} now={a.regime} />}
      {a.node}
    </SettingsCard>
  )
}

/** Settings page card. Only the organization's Logistics Manager sees it, and the Portal Super Admin for the `company` they picked. */
export default function ComplianceSettings({ company }: { company?: string }) {
  const a = useModules(company)
  if (a.why && !a.mods) return <NoAnswer why={a.why} again={() => void a.load()} />
  if (!a.canEdit || !a.mods) return null
  return (
    <SettingsCard id="compliance" icon="compliance-settings" title="COMPLIANCE SETTINGS">
      <div style={about}>
        Customs is the base of every compliance module, and it needs all four logistics modules. What a module needs is
        switched on with it. Applies to every user of the organization.
      </div>
      <ModuleSwitches a={a} />
      {a.node}
    </SettingsCard>
  )
}
