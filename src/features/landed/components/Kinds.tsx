import { useModulesOff } from '@/features/company/modulesOff'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import {
  BASES,
  kindForm,
  labelIn,
  MIXABLE,
  serviceChoices,
  TREATMENTS,
  type Home,
  type Kind,
  type KindForm,
  type MixPart,
} from '../lib/landed'

const Mix = ({ of }: { of: Kind['mix'] }) =>
  of?.map(p => (
    <div key={p.basis} style={{ color: C.faint, fontSize: 12 }}>
      <Value>{p.pct}%</Value> <Word>{labelIn(BASES, p.basis)}</Word>
    </div>
  ))

/** Up to three ways, each with its share of the cost */
function MixFields({ f, set }: { f: KindForm; set: (part: Partial<KindForm>) => void }) {
  const part = (i: number, p: Partial<MixPart>) => set({ mix: f.mix.map((x, n) => (n === i ? { ...x, ...p } : x)) })
  return f.mix.map((x, i) => (
    <div key={i} style={grid}>
      <Field label={`WAY ${i + 1}`}>
        <Select
          value={x.basis}
          disabled={f.used}
          placeholder="Choose a way"
          onChange={basis => part(i, { basis })}
          options={MIXABLE}
        />
      </Field>
      <Field label={`SHARE ${i + 1} IN PERCENT`}>
        <Input
          type="number"
          min={0}
          max={100}
          step="any"
          disabled={f.used}
          value={x.pct}
          onChange={e => part(i, { pct: e.target.value })}
        />
      </Field>
    </div>
  ))
}

/** The kinds of cost of this organization: how each is divided, and whether it belongs to the goods */
export function Kinds({ m, home }: { m: Landed; home: Home }) {
  const alone = useModulesOff().includes('CST')
  return (
    <Card
      title="KINDS OF COST"
      right={
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn small variant="ghost" disabled={!home.on || m.busy} onClick={() => void m.usualKinds()}>
            ADD THE USUAL KINDS
          </Btn>
          <Btn small disabled={!home.on} onClick={() => m.kind.open(kindForm({}, todayIso()))}>
            + NEW KIND
          </Btn>
        </div>
      }
    >
      <div style={{ padding: '10px 16px' }}>
        <Hint>
          {alone
            ? 'Customs is switched off, so the duty is a cost like the others: add a kind for it and enter what was paid. Ask your accountant which costs belong to the goods.'
            : 'The duty needs no kind of cost: it is read from the customs declaration. Ask your accountant which costs belong to the goods.'}
        </Hint>
      </div>
      {home.types.length === 0 ? (
        <Empty>No kinds of cost yet.</Empty>
      ) : (
        <Table heads={['CODE', 'NAME', 'SERVICE', 'DIVIDED BY', 'TREATMENT', 'FIRST DAY', '']}>
          {home.types.map(k => (
            <tr key={k.charge_code + k.effective_from}>
              <Td style={{ color: C.text }}>
                <Value>{k.charge_code}</Value>
              </Td>
              <Td>{k.name}</Td>
              <Td>{k.service ? `${k.service} · ${k.service_name}` : '—'}</Td>
              <Td>
                <Word>{labelIn(BASES, k.basis)}</Word>
                <Mix of={k.mix} />
              </Td>
              <Td>
                <Word>{labelIn(TREATMENTS, k.treatment)}</Word>
              </Td>
              <Td>
                <Value>{k.effective_from}</Value>
              </Td>
              <Td>
                <Btn small variant="ghost" disabled={!home.on} onClick={() => m.kind.open(kindForm(k, todayIso()))}>
                  EDIT
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function KindWindow({ m, home }: { m: Landed; home: Home }) {
  const { row: f, change, close } = m.kind
  if (!f) return null
  const set = (part: Partial<KindForm>) => change(x => ({ ...x, ...part }))
  return (
    <RecordWindow
      kicker="LANDED COST"
      title={f.isNew ? 'NEW KIND OF COST' : 'EDIT KIND OF COST'}
      busy={m.busy}
      close={close}
      save={() => m.saveKind(f)}
    >
      <div style={grid}>
        <Field label="CODE" required>
          <Input
            value={f.charge_code}
            maxLength={20}
            placeholder="FREIGHT"
            disabled={!f.isNew}
            onChange={e => set({ charge_code: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="NAME" required>
          <Input value={f.name} maxLength={200} onChange={e => set({ name: e.target.value })} />
        </Field>
        <Field label="SERVICE">
          <Select value={f.service} onChange={service => set({ service })} options={serviceChoices(home)} />
        </Field>
        <Field label="DIVIDED BY">
          <Select value={f.basis} disabled={f.used} onChange={basis => set({ basis })} options={BASES} />
        </Field>
        {f.basis === 'CHARGEABLE_WEIGHT' && (
          <Field label="KG PER CUBIC METRE" required>
            <Input
              type="number"
              min={0}
              step="any"
              disabled={f.used}
              value={f.volumetric}
              onChange={e => set({ volumetric: e.target.value })}
            />
          </Field>
        )}
        <Field label="TREATMENT">
          <Select
            value={f.treatment}
            disabled={f.used}
            onChange={treatment => set({ treatment })}
            options={TREATMENTS}
          />
        </Field>
        <Field label="FIRST DAY" required>
          <Input
            type="date"
            disabled={f.used}
            value={f.effective_from}
            onChange={e => set({ effective_from: e.target.value })}
          />
        </Field>
      </div>
      <Hint>
        A service is something you buy, and it is listed in Goods &amp; Services. A tax, such as import VAT, has no
        service.
      </Hint>
      {f.basis === 'MIX' && <MixFields f={f} set={set} />}
      {f.used && <Hint>This kind of cost is in use: only its name and its service can be changed.</Hint>}
    </RecordWindow>
  )
}
