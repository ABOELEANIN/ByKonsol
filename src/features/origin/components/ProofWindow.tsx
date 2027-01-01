import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { grid, Hint, RecordWindow, Table } from '@/shared/ui/register'
import type { Origin } from '../hooks/useOrigin'
import { choicesFor, DIRECTIONS, KINDS, withLine, type Home, type LineForm, type ProofForm } from '../lib/origin'
import { acceptName, MARKS, type Mark } from '../lib/questions'

type Set = (part: Partial<ProofForm>) => void

function Head({ f, set, home }: { f: ProofForm; set: Set; home: Home }) {
  const box = (key: Exclude<keyof ProofForm, 'lines' | 'direction' | Mark>, max: number, type?: string) => (
    <Input
      type={type}
      value={f[key]}
      maxLength={type ? undefined : max}
      onChange={e => set({ [key]: e.target.value })}
    />
  )
  const agreements = [
    { value: '', label: 'Without preference' },
    ...home.schemes.map(s => ({ value: s.scheme_code, label: s.short ? `${s.short} · ${s.name}` : s.name })),
  ]
  return (
    <div style={grid}>
      <Field label="DIRECTION">
        <Select
          value={f.direction}
          onChange={v => set({ direction: v as ProofForm['direction'], lines: [] })}
          options={DIRECTIONS}
        />
      </Field>
      <Field label="KIND OF PROOF">
        <Select value={f.kind} onChange={kind => set({ kind })} options={KINDS} />
      </Field>
      <Field label="PROOF NUMBER" required>
        {box('proof_no', 100)}
      </Field>
      <Field label="TRADE AGREEMENT">
        <Select value={f.scheme_code} onChange={scheme_code => set({ scheme_code })} options={agreements} />
      </Field>
      <Field label="COUNTRY OF ORIGIN" required>
        <Input
          value={f.origin_country}
          maxLength={2}
          placeholder="EG"
          onChange={e => set({ origin_country: e.target.value.toUpperCase() })}
        />
      </Field>
      <Field label="ISSUED ON" required>
        {box('issued_on', 0, 'date')}
      </Field>
      <Field label="LAST DAY">{box('valid_until', 0, 'date')}</Field>
      <Field label="ISSUING AUTHORITY">{box('authority', 200)}</Field>
      <Field label="EXPORTER">{box('exporter', 200)}</Field>
      <Field label="MANUFACTURER">{box('manufacturer', 200)}</Field>
      <Field label="IMPORTER">{box('importer', 200)}</Field>
      <Field label="INVOICE">{box('invoice_ref', 200)}</Field>
      <Field label="SHIPMENT">{box('shipment_ref', 200)}</Field>
      <Field label="NOTE">{box('note', 2000)}</Field>
    </div>
  )
}

/** What is unusual about this certificate; the agreement says whether it accepts it */
function Marks({ f, set, home }: { f: ProofForm; set: Set; home: Home }) {
  const says = home.schemes.find(s => s.scheme_code === f.scheme_code)?.marks
  return (
    <div style={{ marginTop: 12 }}>
      {MARKS.map(({ value, label }) => (
        <label key={value} style={{ display: 'flex', gap: 8, color: C.sec, fontSize: 13, marginTop: 6 }}>
          <input type="checkbox" checked={f[value]} onChange={e => set({ [value]: e.target.checked })} />
          <span>{label}</span>
          {f[value] && says && <Badge color={says[value] ? C.green : C.amber}>{acceptName(says[value])}</Badge>}
        </label>
      ))}
      {f.third_party_invoice && (
        <Field label="COMPANY THAT WROTE THE INVOICE" required>
          <Input value={f.third_party} maxLength={200} onChange={e => set({ third_party: e.target.value })} />
        </Field>
      )}
    </div>
  )
}

type LineProps = { l: LineForm; f: ProofForm; home: Home; set: (part: Partial<LineForm> | null) => void }

function Line({ l, f, home, set }: LineProps) {
  const number = (key: 'quantity' | 'ex_works', name: string) => (
    <Td>
      <Input
        aria-label={name}
        type="number"
        min={0}
        step="any"
        value={l[key]}
        onChange={e => set({ [key]: e.target.value })}
        style={{ width: 120 }}
      />
    </Td>
  )
  const issued = f.direction === 'ISSUED'
  return (
    <tr>
      <Td>
        <Select
          value={l.key}
          onChange={key => set({ key, name: '' })}
          placeholder={issued ? 'Choose an export' : 'Choose a lot'}
          options={choicesFor(home, f.direction, l)}
        />
      </Td>
      {number('quantity', 'Quantity on the proof')}
      {issued && f.scheme_code && number('ex_works', 'Ex-works value')}
      <Td>
        <Btn small variant="ghost" color={C.red} onClick={() => set(null)}>
          REMOVE
        </Btn>
      </Td>
    </tr>
  )
}

/** An issued proof is checked under its agreement with every save; a received one names the lot it came with */
export function ProofWindow({ m, home }: { m: Origin; home: Home }) {
  const { row: f, change, close } = m.proof
  if (!f) return null
  const checked = f.direction === 'ISSUED' && !!f.scheme_code
  const setLine = (id: number, part: Partial<LineForm> | null) =>
    change(x => ({
      ...x,
      lines: part ? x.lines.map(l => (l.id === id ? { ...l, ...part } : l)) : x.lines.filter(l => l.id !== id),
    }))
  return (
    <RecordWindow
      kicker="PROOF OF ORIGIN"
      title={f.id ? 'EDIT PROOF' : 'NEW PROOF'}
      busy={m.busy}
      close={close}
      save={() => m.saveProof(f)}
    >
      <Head f={f} home={home} set={part => change(x => ({ ...x, ...part }))} />
      <Marks f={f} home={home} set={part => change(x => ({ ...x, ...part }))} />
      {checked && (
        <Hint>
          The goods are checked under this agreement when you save. The ex-works value is that of the whole export, in
          the currency of the organization.
        </Hint>
      )}
      <div style={{ margin: '10px 0' }}>
        <Btn small variant="ghost" onClick={() => change(withLine)}>
          + LINE OF GOODS
        </Btn>
      </div>
      {f.lines.length === 0 ? (
        <Empty>No goods yet.</Empty>
      ) : (
        <Table heads={['GOODS', 'QUANTITY', ...(checked ? ['EX-WORKS VALUE'] : []), '']}>
          {f.lines.map(l => (
            <Line key={l.id} l={l} f={f} home={home} set={part => setLine(l.id, part)} />
          ))}
        </Table>
      )}
    </RecordWindow>
  )
}
