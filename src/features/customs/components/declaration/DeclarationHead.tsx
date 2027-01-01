'use client'
import { C, exo, Field, Input, Select } from '@/shared/ui/kit'
import { useModulesOff } from '@/features/company/modulesOff'
import { regimesFor } from '@/shared/lib/regimes'
import { CHANNELS, D_STATUS, dt, FILED_BY, TYPES } from '../../lib/customs'
import { EFFECTS, PROCEDURES, SCENARIOS, wordOf } from '../../lib/clearance'
import type { Dec } from '../../lib/customs'
import { isExport, withType } from '../../lib/declaration'
import type { Customs } from '../../hooks/useCustoms'
import { Word } from '@/shared/ui/register'
import { Places } from './Places'

export type Part = { m: Customs; dec: Dec; set: (part: Partial<Dec>) => void }
/** The number that ties the declaration to its shipment: UCRD for an export, ACID for an import */
const Ucr = ({ dec, set }: Part) => (
  <Field label="UCRD NO">
    <Input
      value={dec.ucr_no || ''}
      maxLength={19}
      placeholder="19 digits"
      onChange={e => set({ ucr_no: e.target.value.replace(/\D/g, '') })}
    />
  </Field>
)
const Acid = ({ m, dec, set }: Part) => (
  <Field label="ACID NO">
    <Input
      list="byk-cst-acid"
      value={dec.acid_no || ''}
      maxLength={19}
      placeholder="19 digits"
      onChange={e => {
        set({ acid_no: e.target.value.replace(/\D/g, ''), acid_id: null })
      }}
    />
    <datalist id="byk-cst-acid">
      {(m.home?.acid || []).map(a => (
        <option key={a.id} value={a.acid_no}>{`${a.acid_no} · ${a.shipment_ref || ''}`}</option>
      ))}
    </datalist>
  </Field>
)
/** The columns, empty where nothing is filled in yet */
const EMPTY = {
  ...{ decl_type: '', declaration_no: '', regime: '', status: '', shipment_id: '' },
  ...{ currency: '', channel: '', remark: '' },
  ...{ filed_by: '', manual_reason: '', manual_paper: '' },
}
const filled = (dec: Dec) => {
  const texts = { ...EMPTY }
  for (const k of Object.keys(EMPTY) as (keyof typeof EMPTY)[]) texts[k] = dec[k] || ''
  return texts
}

/** Filed through Nafeza or by hand; by hand, customs gives a reason and a paper */
function FiledBy({ v, set }: { v: typeof EMPTY; set: Part['set'] }) {
  return (
    <>
      <Field label="FILED">
        <Select value={v.filed_by} placeholder="—" onChange={x => set({ filed_by: x })} options={FILED_BY} />
      </Field>
      {v.filed_by === 'MANUAL' && (
        <>
          <Field label="WHY BY HAND" required>
            <Input value={v.manual_reason} maxLength={500} onChange={e => set({ manual_reason: e.target.value })} />
          </Field>
          <Field label="PAPER OR FILE NAME" required>
            <Input value={v.manual_paper} maxLength={200} onChange={e => set({ manual_paper: e.target.value })} />
          </Field>
        </>
      )}
    </>
  )
}

const faint = { color: C.faint, fontSize: 12, marginTop: 4 }
/** Why the goods leave, and what that does for the duty of their materials */
function Export({ of }: { of: Dec }) {
  return (
    <>
      {of.scenario && (
        <div style={faint}>
          <Word>Scenario:</Word> <Word>{wordOf(SCENARIOS, of.scenario)}</Word>
        </div>
      )}
      {of.settles?.map(e => (
        <div key={e} style={faint}>
          <Word>{EFFECTS[e] ?? e}</Word>
        </div>
      ))}
    </>
  )
}

/** The upper part of the form: everything except the lines */
export function DeclarationHead({ m, dec, change }: { m: Customs; dec: Dec; change: (to: (d: Dec) => Dec) => void }) {
  const isEcd = isExport(dec)
  const off = useModulesOff()
  const set = (part: Partial<Dec>) => change(d => ({ ...d, ...part }))
  const part = { m, dec, set }
  const v = filled(dec)
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
        <Field label="TYPE" required>
          <Select value={v.decl_type} onChange={t => change(d => withType(d, t))} options={TYPES} />
        </Field>
        {isEcd ? <Ucr {...part} /> : <Acid {...part} />}
        <Field label="DECLARATION NO">
          <Input value={v.declaration_no} onChange={e => set({ declaration_no: e.target.value })} />
        </Field>
        <Field label="REGIME" required>
          <Select
            value={v.regime}
            onChange={(v: string) => set({ regime: v })}
            options={regimesFor(v.decl_type, off)}
          />
          {dec.procedure && (
            <div style={{ color: C.faint, fontSize: 12, marginTop: 4 }}>
              <Word>Procedure:</Word> <Word>{wordOf(PROCEDURES, dec.procedure)}</Word>
            </div>
          )}
          <Export of={dec} />
        </Field>
        <Field label="STATUS">
          <Select value={v.status} onChange={(v: string) => set({ status: v })} options={D_STATUS} />
        </Field>
        <Field label="SHIPMENT">
          <Select
            value={v.shipment_id}
            onChange={(v: string) => set({ shipment_id: v })}
            placeholder="None"
            options={m.shipOpts}
          />
        </Field>
        <Field label="CURRENCY">
          <Input value={v.currency} maxLength={3} onChange={e => set({ currency: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="EXCHANGE RATE">
          <Input value={dec.fx_rate ?? ''} onChange={e => set({ fx_rate: e.target.value })} />
        </Field>
        <Field label="CHANNEL">
          <Select value={v.channel} onChange={(v: string) => set({ channel: v })} placeholder="—" options={CHANNELS} />
        </Field>
        <Field label="LODGED">
          <Input type="date" value={dt(dec.lodged_at)} onChange={e => set({ lodged_at: e.target.value })} />
        </Field>
        <Field label="RELEASED">
          <Input type="date" value={dt(dec.released_at)} onChange={e => set({ released_at: e.target.value })} />
        </Field>
        <FiledBy v={v} set={set} />
      </div>
      <Places {...part} />
      <Field label="REMARK">
        <Input value={v.remark} onChange={e => set({ remark: e.target.value })} />
      </Field>
      <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, margin: '4px 0 0', lineHeight: 1.6 }}>
        {isEcd
          ? 'An ECD is linked by its UCRD and its lines link to sales invoice lines.'
          : 'An ICD is linked by its ACID and its lines link to purchase invoice lines.'}{' '}
        {'A declaration can be saved as a draft without it; it is needed before the status moves on from DRAFT.'}
      </div>
    </>
  )
}
