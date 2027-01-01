'use client'
import Link from 'next/link'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { Select } from '@/shared/ui/kit'
import { Hint } from '@/shared/ui/register'
import { useReadPapers } from '../hooks/useReadPapers'
import { useStartGoods, type Start } from '../hooks/useStartGoods'
import { useOwnSite } from '../hooks/useOwnSite'
import { createIssued, createOwn, EMPTY } from '../hooks/newRequest'
import { capacitiesOf, kindOf, MODULES, modulesWith, partiesOf, type Picked, type StartChoices } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'
import LinePicker from './LinePicker'
import { ReadPapers } from './papers/ReadPapers'
import { NobodyMay, NothingIssued, PartyChoice } from './PartyChoice'
import { useRouter } from 'next/navigation'
import { incotermOptions } from '@/shared/lib/incotermOptions'
import { regimeLabel } from '@/shared/lib/customsRegime'
import { useModulesOff } from '@/features/company/features'
import { useCompanyLists } from '@/features/company/profile'

const moduleColor: Record<string, string> = {
  FOU: '#129AF1',
  FIN: '#8844F5',
  LOU: '#22C55E',
  LIN: '#F97316',
}

const labelStyle: React.CSSProperties = {
  fontFamily: "'Poppins',sans-serif",
  fontSize: 12,
  color: 'var(--byk-dim)',
  letterSpacing: '0.03em',
  textTransform: 'uppercase',
}

const field = (label: string, children: React.ReactNode) => (
  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <span style={labelStyle}>{label}</span>
    {children}
  </label>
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

/** Two fields beside each other, on a phone under each other */
const beside: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
  gap: '20px 24px',
  alignItems: 'start',
}
const selectStyle: React.CSSProperties = { ...inputStyle, appearance: 'none' as const }

type SetField = (k: keyof typeof EMPTY, v: string) => void

/** Which way the goods go: abroad or at home, out or in */
function ModuleChoice({ modules, chosen, set }: { modules: string[]; chosen: string; set: SetField }) {
  return (
    <div role="group" aria-label="LOGISTICS MODULES" style={{ marginBottom: 28 }}>
      <div style={{ ...labelStyle, marginBottom: 6 }}>LOGISTICS MODULES</div>
      <div style={{ display: 'flex', gap: 10 }}>
        {modules.map(m => (
          <button
            key={m}
            type="button"
            onClick={() => set('module_code', m)}
            style={{
              flex: 1,
              padding: '14px 10px',
              borderRadius: 8,
              border: `1px solid ${chosen === m ? moduleColor[m] : 'var(--byk-border)'}`,
              background: chosen === m ? `${moduleColor[m]}14` : 'var(--byk-bg)',
              color: chosen === m ? moduleColor[m] : 'var(--byk-dim)',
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
    </div>
  )
}

/** The Incoterm of orders that were issued to my organization stays as it was agreed */
function Terms({ form, set, issued }: { form: typeof EMPTY; set: SetField; issued: boolean }) {
  return (
    <div>
      {field(
        'INCOTERM',
        <Select
          aria-label="INCOTERM"
          style={selectStyle}
          disabled={issued}
          value={form.incoterm}
          onChange={v => set('incoterm', v)}
          options={incotermOptions()}
        />,
      )}
    </div>
  )
}

/** In which capacity the goods are imported or exported, when the organization has several */
function CapacityChoice({ codes, chosen, set }: { codes: string[]; chosen: string; set: SetField }) {
  const { capacities } = useCompanyLists()
  if (!codes.length) return null
  return field(
    'TRADE CAPACITY',
    <Select
      aria-label="TRADE CAPACITY"
      style={selectStyle}
      value={codes.includes(chosen) ? chosen : ''}
      onChange={v => set('trade_capacity', v)}
      placeholder="— select —"
      options={codes.map(c => ({ value: c, label: `${c} · ${capacities.find(x => x.code === c)?.name ?? ''}` }))}
    />,
  )
}

/** The own site of the goods, when the sites of the organization are not all in the same area */
function OwnSite({ of, chosen, set }: { of: StartChoices | null; chosen: string; set: (site: string) => void }) {
  if (!of?.sites?.length) return null
  return (
    <div>
      {field(
        'YOUR OWN SITE *',
        <Select
          aria-label="YOUR OWN SITE *"
          style={selectStyle}
          value={chosen}
          onChange={set}
          placeholder="— select —"
          options={of.sites.map(s => ({ value: s.id, label: `${s.name} · ${regimeLabel(s.area)}` }))}
        />,
      )}
      <Hint>Your sites are not all in the same area. The site decides whether the goods cross the customs border.</Hint>
    </div>
  )
}

function Words({ form, set }: { form: typeof EMPTY; set: SetField }) {
  return (
    <>
      {field(
        'DESCRIPTION',
        <input
          style={inputStyle}
          placeholder="Brief description of the request"
          value={form.description}
          onChange={e => set('description', e.target.value)}
        />,
      )}
      <Hint>Next comes THE PLAN: the Logistics team chooses the mode of transport and the route.</Hint>
    </>
  )
}

function Refused({ error }: { error: string }) {
  return (
    <>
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
    </>
  )
}

/** The first kind of shipment this person may use for these orders and that has a vendor or customer, else the first one at all */
const firstFor = (kind: OrderKind | undefined, modules: string[], choices: StartChoices | null) => {
  const fit = modules.filter(m => !kind || kindOf(m) === kind)
  return fit.find(m => partiesOf(choices, m).length) ?? fit[0] ?? modules[0] ?? ''
}

/** What has to be chosen before the shipping request is created */
function missingOf(kind: OrderKind, party: string, goods: Picked[], issued: boolean) {
  if (!party && issued) return 'Choose the organization that issued the orders first'
  if (!party) return kind === 'PO' ? 'Choose the vendor first' : 'Choose the customer first'
  return goods.length ? '' : 'Choose the goods of an approved order first'
}

function Buttons({ saving, color, back }: { saving: boolean; color: string; back: string }) {
  return (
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
        {saving ? 'CREATING…' : 'CREATE SHIPPING REQUEST'}
      </button>
      <Link
        href={back}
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
  )
}

/** Who asks: the organization itself, or the vendor or customer the orders were issued to */
const SIDES = {
  own: { create: createOwn, back: '/shipments', Nobody: NobodyMay },
  issued: { create: createIssued, back: '/portal', Nobody: NothingIssued },
}

type Props = {
  choices: StartChoices | null
  start?: Start
  /** A vendor or customer asks for goods of orders that were issued to it (docs/adr/0044) */
  issued?: boolean
}
/** THE TRIGGER, step 1 of every process: one vendor or customer, whole or part orders and goods, and the shipping request is created */
export default function NewShipmentForm({ choices: first, start, issued = false }: Props) {
  const router = useRouter()
  const side = SIDES[issued ? 'issued' : 'own']
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState(EMPTY)
  const off = useModulesOff()
  const { choices, chooseSite } = useOwnSite(first, setForm, setError)
  const modules = MODULES.filter(
    // the two places decide between FIN or FOU and LIN or LOU, so a vendor or customer has no choice between them
    m => !off.includes(m) && choices?.[kindOf(m)].may && (!issued || partiesOf(choices, m).length),
  )
  // the first kind this person may use, until another one is chosen
  const kind = modules.includes(form.module_code) ? form.module_code : firstFor(start?.kind, modules, choices)
  const { goods, notice, choose, chooseParty } = useStartGoods({
    kind: kindOf(kind),
    start,
    refused: setError,
    termsOf: line => setForm(f => ({ ...f, incoterm: line.incoterm || f.incoterm })),
    // the goods that were taken along decide between abroad and at home
    withWhom: id =>
      setForm(f => ({
        ...f,
        counterparty_id: id,
        module_code: modulesWith(choices, kind, id).find(m => modules.includes(m)) ?? f.module_code,
      })),
  })

  const papers = useReadPapers({ module: kind, issued, party: form.counterparty_id, goods })

  function set(k: keyof typeof form, v: string) {
    setForm(f => ({ ...f, [k]: v }))
    // another way of shipping is with other vendors or customers
    if (k === 'module_code' && v !== kind) {
      setForm(f => ({ ...f, trade_capacity: '' }))
      chooseParty('')
    }
  }
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const site = !!choices?.sites?.length && !form.own_site && 'Choose your own site first'
    const missing = site || missingOf(kindOf(kind), form.counterparty_id, goods, issued)
    if (missing) return setError(missing)
    setSaving(true)
    setError('')
    try {
      // created and started together: when anything is refused, nothing of it stays
      const id = await side.create(createClient(), kind, form, goods, papers.toSave)
      router.push(`/shipments/${id}`)
    } catch (e) {
      setError(errorText(e))
      setSaving(false)
    }
  }

  const color = moduleColor[kind] ?? '#129AF1'
  if (!kind) return <side.Nobody />

  return (
    <form onSubmit={handleSubmit}>
      <ModuleChoice modules={modules} chosen={kind} set={set} />
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderInlineStart: `3px solid ${color}`,
          borderRadius: 10,
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <OwnSite of={choices} chosen={form.own_site} set={site => void chooseSite(site, kind)} />
        <div style={beside}>
          <PartyChoice
            kind={kindOf(kind)}
            parties={partiesOf(choices, kind)}
            chosen={form.counterparty_id}
            issued={issued}
            set={chooseParty}
          />
          <Terms {...{ form, set, issued }} />
          <CapacityChoice codes={capacitiesOf(choices, kind)} chosen={form.trade_capacity} set={set} />
        </div>
        {notice && <Hint>{notice}</Hint>}
        {form.counterparty_id && (
          <LinePicker kind={kindOf(kind)} party={form.counterparty_id} chosen={goods} issued={issued} set={choose} />
        )}
        <ReadPapers papers={papers} goods={goods} setGoods={choose} />
        <Words {...{ form, set }} />
      </div>

      <Refused {...{ error }} />
      <Buttons {...{ saving, color }} back={side.back} />
    </form>
  )
}
