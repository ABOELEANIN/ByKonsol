import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import { BASES, kindForm, labelIn, TREATMENTS, type Home, type KindForm } from '../lib/landed'

/** The kinds of cost of this organization: how each is divided, and whether it belongs to the goods */
export function Kinds({ m, home }: { m: Landed; home: Home }) {
  return (
    <Card
      title="KINDS OF COST"
      right={
        <Btn small disabled={!home.on} onClick={() => m.kind.open(kindForm({}, todayIso()))}>
          + NEW KIND
        </Btn>
      }
    >
      <div style={{ padding: '10px 16px' }}>
        <Hint>
          The duty needs no kind of cost: it is read from the customs declaration. Ask your accountant which costs
          belong to the goods.
        </Hint>
      </div>
      {home.types.length === 0 ? (
        <Empty>No kinds of cost yet.</Empty>
      ) : (
        <Table heads={['CODE', 'NAME', 'DIVIDED BY', 'TREATMENT', 'FIRST DAY', '']}>
          {home.types.map(k => (
            <tr key={k.charge_code + k.effective_from}>
              <Td style={{ color: C.text }}>
                <Value>{k.charge_code}</Value>
              </Td>
              <Td>{k.name}</Td>
              <Td>
                <Word>{labelIn(BASES, k.basis)}</Word>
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

export function KindWindow({ m }: { m: Landed }) {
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
      {f.used && <Hint>This kind of cost is in use: only its name can be changed.</Hint>}
    </RecordWindow>
  )
}
