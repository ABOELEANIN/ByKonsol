'use client'
import { C, exo, Field, Input, Select } from '@/shared/ui/kit'
import { CHANNELS, D_STATUS, dt, REGIMES, TYPES } from '../../lib/customs'
import type { Dec } from '../../lib/customs'
import { isExport, withType } from '../../lib/declaration'
import type { Customs } from '../../hooks/useCustoms'

/** The upper part of the form: everything except the lines */
export function DeclarationHead({ m, dec, change }: { m: Customs; dec: Dec; change: (to: (d: Dec) => Dec) => void }) {
  const isEcd = isExport(dec)
  const set = (part: Partial<Dec>) => change(d => ({ ...d, ...part }))
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
        <Field label="TYPE" required>
          <Select value={dec.decl_type || ''} onChange={t => change(d => withType(d, t))} options={TYPES} />
        </Field>
        {isEcd ? (
          <Field label="UCR NO">
            <Input
              value={dec.ucr_no || ''}
              placeholder="Unique Consignment Reference"
              onChange={e => set({ ucr_no: e.target.value.toUpperCase() })}
            />
          </Field>
        ) : (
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
        )}
        <Field label="DECLARATION NO">
          <Input value={dec.declaration_no || ''} onChange={e => set({ declaration_no: e.target.value })} />
        </Field>
        <Field label="REGIME" required>
          <Select value={dec.regime || ''} onChange={(v: string) => set({ regime: v })} options={REGIMES} />
        </Field>
        <Field label="STATUS">
          <Select value={dec.status || ''} onChange={(v: string) => set({ status: v })} options={D_STATUS} />
        </Field>
        <Field label="SHIPMENT">
          <Select
            value={dec.shipment_id || ''}
            onChange={(v: string) => set({ shipment_id: v })}
            placeholder="None"
            options={m.shipOpts}
          />
        </Field>
        <Field label="CUSTOMS OFFICE">
          <Input
            list="byk-cst-ports"
            value={dec.customs_office || ''}
            placeholder="EGALY"
            onChange={e => {
              set({ customs_office: e.target.value.toUpperCase().split(' ')[0] })
              m.ports.find(e.target.value)
            }}
          />
          <datalist id="byk-cst-ports">
            {m.ports.options.map(p => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </datalist>
        </Field>
        <Field label="CURRENCY">
          <Input
            value={dec.currency || ''}
            maxLength={3}
            onChange={e => set({ currency: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="EXCHANGE RATE">
          <Input value={dec.fx_rate ?? ''} onChange={e => set({ fx_rate: e.target.value })} />
        </Field>
        <Field label="CHANNEL">
          <Select
            value={dec.channel || ''}
            onChange={(v: string) => set({ channel: v })}
            placeholder="—"
            options={CHANNELS}
          />
        </Field>
        <Field label="LODGED">
          <Input type="date" value={dt(dec.lodged_at)} onChange={e => set({ lodged_at: e.target.value })} />
        </Field>
        <Field label="RELEASED">
          <Input type="date" value={dt(dec.released_at)} onChange={e => set({ released_at: e.target.value })} />
        </Field>
      </div>
      <Field label="REMARK">
        <Input value={dec.remark || ''} onChange={e => set({ remark: e.target.value })} />
      </Field>
      <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, margin: '4px 0 0', lineHeight: 1.6 }}>
        {isEcd
          ? 'An ECD is linked by its UCR and its lines link to sales invoice lines.'
          : 'An ICD is linked by its ACID and its lines link to purchase invoice lines.'}{' '}
        {'A declaration can be saved as a draft without it; it is needed before the status moves on from DRAFT.'}
      </div>
    </>
  )
}
