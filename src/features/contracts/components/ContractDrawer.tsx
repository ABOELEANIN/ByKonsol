import { useState } from 'react'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Btn, C, Drawer, Field, Input, Select } from '@/shared/ui/kit'
import type { Contracts } from '../hooks/useContracts'
import { newLine, PARTY, type ContractForm, type LineForm } from '../lib/contract'
import { grid, select } from './look'
import { LevelsForm } from './Levels'
import { TariffLine } from './TariffLine'

type Set = (change: Partial<ContractForm>) => void

function Head({ f, set, isAdmin, tariffs }: { f: ContractForm; set: Set; isAdmin: boolean; tariffs: boolean }) {
  return (
    <>
      {tariffs && isAdmin && !f.id && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: C.sec, fontSize: 13 }}>
          <input type="checkbox" checked={f.published} onChange={e => set({ published: e.target.checked })} />
          <span>Published tariff: every organization may use it</span>
        </label>
      )}
      {/* the way from one page to the other, for a row that was entered on the wrong one */}
      {f.id && !f.published && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: C.sec, fontSize: 13 }}>
          <input type="checkbox" checked={f.is_tariff} onChange={e => set({ is_tariff: e.target.checked })} />
          <span>This is a tariff, not a contract</span>
        </label>
      )}
      <div style={grid}>
        <Field label={tariffs ? 'TARIFF OF' : 'WITH'} required>
          <Input value={f.party_name} maxLength={200} onChange={e => set({ party_name: e.target.value })} />
        </Field>
        <Field label="KIND">
          <Select value={f.party_kind} onChange={v => set({ party_kind: v })} options={PARTY} />
        </Field>
        <Field label={tariffs ? 'TARIFF NUMBER' : 'CONTRACT NUMBER'}>
          <Input value={f.contract_no} maxLength={100} onChange={e => set({ contract_no: e.target.value })} />
        </Field>
        <Field label="CURRENCY" required>
          <CurrencySelect style={select} value={f.currency} onChange={v => set({ currency: v })} />
        </Field>
        <Field label="FIRST DAY" required>
          <Input type="date" value={f.valid_from} onChange={e => set({ valid_from: e.target.value })} />
        </Field>
        <Field label="LAST DAY">
          <Input type="date" value={f.valid_to} onChange={e => set({ valid_to: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </>
  )
}

/** Asks once more before a contract is deleted */
function DeleteButton({ m, id }: { m: Contracts; id: string }) {
  const [sure, setSure] = useState(false)
  return (
    <Btn variant="ghost" color={C.red} disabled={m.busy} onClick={() => (sure ? m.remove(id) : setSure(true))}>
      {sure ? 'REALLY DELETE?' : 'DELETE'}
    </Btn>
  )
}

const titleOf = (old: boolean, tariffs: boolean) =>
  tariffs ? (old ? 'EDIT TARIFF' : 'NEW TARIFF') : old ? 'EDIT CONTRACT' : 'NEW CONTRACT'

export function ContractDrawer({ m, isAdmin }: { m: Contracts; isAdmin: boolean }) {
  const { form: f, setForm, busy, save, tariffs } = m
  if (!f) return null
  const set: Set = change => setForm({ ...f, ...change })
  const setLine = (at: number, l: LineForm | null) =>
    set({ lines: l ? f.lines.map((x, i) => (i === at ? l : x)) : f.lines.filter((_, i) => i !== at) })
  return (
    <Drawer
      open
      onClose={() => setForm(null)}
      kicker={tariffs ? 'TARIFFS' : 'CONTRACTS'}
      title={titleOf(!!f.id, tariffs)}
      footer={
        <>
          {f.id && <DeleteButton m={m} id={f.id} />}
          <Btn variant="ghost" onClick={() => setForm(null)} disabled={busy}>
            CANCEL
          </Btn>
          <Btn onClick={save} disabled={busy}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <Head f={f} set={set} isAdmin={isAdmin} tariffs={tariffs} />
      <div style={{ color: C.faint, fontSize: 12 }}>
        Day 1 is the first day after the arrival. A price counts from its day until the next price begins.
      </div>
      {f.used && (
        <>
          <Field label="CHANGED PRICES COUNT FROM">
            <Input type="date" value={f.change_from} onChange={e => set({ change_from: e.target.value })} />
          </Field>
          <div style={{ color: C.faint, fontSize: 12 }}>
            {tariffs
              ? 'Shipments use this tariff. Those that arrived before this day keep the prices they had.'
              : 'Shipments use this contract. Those that arrived before this day keep the prices they had.'}
          </div>
        </>
      )}
      {f.lines.map((l, i) => (
        <TariffLine key={i} l={l} set={x => setLine(i, x)} />
      ))}
      <div>
        <Btn small variant="ghost" onClick={() => set({ lines: [...f.lines, newLine(f.lines.at(-1)?.svc)] })}>
          + ADD LINE
        </Btn>
      </div>
      {!tariffs && <LevelsForm f={f} set={set} />}
    </Drawer>
  )
}
