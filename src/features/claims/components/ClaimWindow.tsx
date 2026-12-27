import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import type { Claims } from '../hooks/useClaims'
import {
  claimForm,
  dutyLeft,
  lineName,
  money,
  support,
  valueLeft,
  withAllDuty,
  withLine,
  type ClaimForm,
  type DutyLine,
  type ExportLine,
  type Home,
  type LineForm,
} from '../lib/claims'
import { inTime, named, programmeOf, ratesFor, type Programme } from '../lib/programmes'
import { marksOn, type Trademark } from '../lib/trademarks'
import { grid, Hint, num, Table, Value } from '@/shared/ui/register'
import { FormWindow } from './parts'

type LineProps = { f: ClaimForm; mine: LineForm[]; setLine: (id: string, l: Partial<LineForm> | null) => void }
const Amount = (p: React.InputHTMLAttributes<HTMLInputElement>) => (
  <Input type="number" min={0} step="any" style={{ width: 140 }} {...p} />
)
const ownAmount = (mine: LineForm[], id: string, key: 'amount' | 'basis') =>
  Number(mine.find(l => l.declaration_line_id === id)?.[key]) || 0

/** Import lines with paid duty: only what released exports prove can be asked back */
function DutyLines({ rows, f, mine, setLine, all }: LineProps & { rows: DutyLine[]; all: () => void }) {
  const some = rows.some(r => dutyLeft(r, ownAmount(mine, r.line_id, 'amount')))
  return (
    <>
      <div style={{ margin: '10px 0' }}>
        <Btn small disabled={!some} onClick={all}>
          CLAIM ALL THAT IS PROVEN
        </Btn>
      </div>
      <Table heads={['IMPORT LINE', 'PAID DUTY', 'EXPORTED %', 'PROVEN %', 'LEFT TO CLAIM', 'LAST DAY', 'AMOUNT']}>
        {rows.map(r => {
          const left = dutyLeft(r, ownAmount(mine, r.line_id, 'amount'))
          const at = f.lines.find(l => l.declaration_line_id === r.line_id)
          return (
            <tr key={r.line_id}>
              <Td>
                <Value>{lineName(r)}</Value>
              </Td>
              <Td style={num}>
                <Value>
                  {money(r.paid)} {r.currency}
                </Value>
              </Td>
              <Td style={num}>
                <Value>{money(r.share_used * 100)}</Value>
              </Td>
              <Td style={num}>
                <Value>{money(r.share_proven * 100)}</Value>
              </Td>
              <Td style={num}>
                <Value>{money(left)}</Value>
              </Td>
              <Td>
                <Value>{r.last_day || '—'}</Value>
              </Td>
              <Td>
                <div style={{ display: 'flex', gap: 6 }}>
                  <Amount
                    aria-label={`Amount for ${lineName(r)}`}
                    value={at?.amount || ''}
                    disabled={!left}
                    onChange={e => setLine(r.line_id, e.target.value ? { amount: e.target.value } : null)}
                  />
                  <Btn
                    small
                    variant="ghost"
                    disabled={!left}
                    onClick={() => setLine(r.line_id, { amount: String(left) })}
                  >
                    ALL
                  </Btn>
                </div>
              </Td>
            </tr>
          )
        })}
      </Table>
    </>
  )
}

type RateProps = { r: ExportLine; at?: LineForm; g?: Programme; setLine: LineProps['setLine'] }
/** A programme of the list gives the rates to choose from; for a typed one the rate is typed */
function RateBox({ r, at, g, setLine }: RateProps) {
  const set = (rate_pct: string) => setLine(r.line_id, { rate_pct })
  const name = `Rate for ${lineName(r)}`
  if (!g)
    return (
      <Amount
        aria-label={name}
        value={at?.rate_pct || ''}
        max={100}
        disabled={!at}
        onChange={e => set(e.target.value)}
      />
    )
  const rates = ratesFor(g, r.hs_code)
  if (!rates.length) return <span style={{ color: C.amber }}>No rate for this HS code</span>
  return (
    <Select
      aria-label={name}
      value={at?.rate_pct || ''}
      disabled={!at}
      onChange={set}
      placeholder="Choose"
      options={rates.map(x => ({ value: String(x.rate_pct), label: `${x.rate_pct} % · ${x.sector}` }))}
    />
  )
}

/** The own registered trademark the goods were exported under. What it adds depends on the day of the export. */
function MarkBox({ r, at, marks, setLine }: Omit<RateProps, 'g'> & { marks: Trademark[] }) {
  const pct = r.trademark_pct
  const held = marksOn(marks, r.released_at)
  if (pct === null || !held.length) return <Value>—</Value>
  return (
    <Select
      aria-label={`Trademark for ${lineName(r)}`}
      value={at?.trademark_id || ''}
      disabled={!at}
      onChange={id => setLine(r.line_id, { trademark_id: id, trademark_pct: id ? String(pct) : '' })}
      placeholder="None"
      options={held.map(x => ({ value: x.id, label: `${x.name} · ${pct} %` }))}
    />
  )
}

const ADJUSTED = { addition: 'Added', deduction: 'Taken off' } as const
/** What the programme adds to or takes off an amount, with its rule */
function Adjusted({ r, at, setLine }: Omit<RateProps, 'g'>) {
  const changed = !!(at?.addition || at?.deduction)
  return (
    <>
      {(['addition', 'deduction'] as const).map(key => (
        <Td key={key}>
          <Amount
            aria-label={`${ADJUSTED[key]} for ${lineName(r)}`}
            value={at?.[key] || ''}
            disabled={!at}
            onChange={e => setLine(r.line_id, { [key]: e.target.value })}
          />
        </Td>
      ))}
      <Td>
        <Input
          aria-label={`Rule for ${lineName(r)}`}
          value={at?.adjust_rule || ''}
          maxLength={300}
          disabled={!changed}
          onChange={e => setLine(r.line_id, { adjust_rule: e.target.value })}
        />
      </Td>
    </>
  )
}

/** The trademark that has the name of the brand of the goods, with what it adds */
const brandOf = (r: ExportLine) =>
  r.trademark_id ? { trademark_id: r.trademark_id, trademark_pct: String(r.trademark_pct) } : {}

/** Lines of released exports: the part of their value that is claimed, times the rate of the programme */
type ExportProps = LineProps & { rows: ExportLine[]; g?: Programme; marks: Trademark[] }
function ExportLines({ rows, f, mine, setLine, g, marks }: ExportProps) {
  // the closest rate of the programme and the trademark of the brand are filled in with the value
  const setBasis = (r: ExportLine, basis: string) => {
    const at = f.lines.find(l => l.declaration_line_id === r.line_id)
    const rate = at?.rate_pct || (g && ratesFor(g, r.hs_code)[0]?.rate_pct)
    const mark = at || r.trademark_pct === null ? {} : brandOf(r)
    setLine(r.line_id, basis ? { basis, rate_pct: rate ? String(rate) : '', ...mark } : null)
  }
  return (
    <Table
      heads={[
        ...['EXPORT LINE', 'LEFT TO CLAIM', 'VALUE CLAIMED', 'RATE %', 'TRADEMARK'],
        ...['ADDED', 'TAKEN OFF', 'RULE FOR IT', 'AMOUNT'],
      ]}
    >
      {rows
        .filter(
          r =>
            r.status === 'RELEASED' &&
            (!g || inTime(g, r.released_at) || f.lines.some(l => l.declaration_line_id === r.line_id)),
        )
        .map(r => {
          const at = f.lines.find(l => l.declaration_line_id === r.line_id)
          return (
            <tr key={r.line_id}>
              <Td>
                <Value>{lineName(r)}</Value>
              </Td>
              <Td style={num}>
                {r.value === null ? (
                  <span style={{ color: C.amber }}>Exchange rate missing</span>
                ) : (
                  <Value>
                    {money(valueLeft(r, f.programme, ownAmount(mine, r.line_id, 'basis')))} {r.currency}
                  </Value>
                )}
              </Td>
              <Td>
                <Amount
                  aria-label={`Value for ${lineName(r)}`}
                  value={at?.basis || ''}
                  disabled={r.value === null}
                  onChange={e => setBasis(r, e.target.value)}
                />
              </Td>
              <Td>
                <RateBox r={r} at={at} g={g} setLine={setLine} />
              </Td>
              <Td>
                <MarkBox r={r} at={at} marks={marks} setLine={setLine} />
              </Td>
              <Adjusted r={r} at={at} setLine={setLine} />
              <Td style={num}>
                <Value>{at ? money(support(at)) : ''}</Value>
              </Td>
            </tr>
          )
        })}
    </Table>
  )
}

function Head({ f, set, home }: { f: ClaimForm; set: (p: Partial<ClaimForm>) => void; home: Home }) {
  const sources = home.sources
    .filter(s => s.module === f.module)
    .map(s => ({
      value: s.id,
      label: `${s.verified_on ? '✓ ' : ''}${s.regulation}${s.article ? ` · ${s.article}` : ''}`,
    }))
  return (
    <div style={grid}>
      <Field label="CLAIM NUMBER">
        <Input
          value={f.claim_no}
          maxLength={60}
          placeholder="Empty = the next number"
          onChange={e => set({ claim_no: e.target.value })}
        />
      </Field>
      {f.module === 'EDF' && (
        <Field label="SUPPORT PROGRAMME" required>
          <Input
            value={f.programme}
            maxLength={200}
            list="support-programmes"
            onChange={e => set(named(f, e.target.value, home.programmes))}
          />
          <datalist id="support-programmes">
            {home.programmes.map(g => (
              <option key={g.id} value={g.name} />
            ))}
          </datalist>
        </Field>
      )}
      <Field label="AUTHORITY">
        <Input value={f.authority} maxLength={200} onChange={e => set({ authority: e.target.value })} />
      </Field>
      <Field label="NEXT DAY">
        <Input type="date" value={f.due_on} onChange={e => set({ due_on: e.target.value })} />
      </Field>
      <Field label="LEGAL SOURCE">
        <Select value={f.source_id} onChange={source_id => set({ source_id })} options={sources} placeholder="None" />
      </Field>
      <Field label="NOTE">
        <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
      </Field>
    </div>
  )
}

/** The lines to choose from, with what is left of each */
function Lines({ m, f, home }: { m: Claims; f: ClaimForm; home: Home }) {
  const { change } = m.claim
  const setLine = (id: string, part: Partial<LineForm> | null) => change(x => withLine(x, id, part))
  // what this claim already holds counts as free: the save replaces it
  const saved = home.claims.find(c => c.id === f.id)
  const mine = saved ? claimForm(saved).lines : []
  const rows = m.lines[f.module]
  if (!rows) return <Waiting why={m.linesWhy} again={() => m.loadLines(f.module)} />
  if (f.module !== 'EDF')
    return rows.length ? (
      <DutyLines
        rows={rows as DutyLine[]}
        f={f}
        mine={mine}
        setLine={setLine}
        all={() => change(x => withAllDuty(x, rows as DutyLine[], mine))}
      />
    ) : (
      <Empty>No import line with paid duty yet.</Empty>
    )
  return rows.length ? (
    <ExportLines
      rows={rows as ExportLine[]}
      f={f}
      mine={mine}
      setLine={setLine}
      g={programmeOf(home.programmes, f.programme)}
      marks={home.trademarks}
    />
  ) : (
    <Empty>No export declaration yet.</Empty>
  )
}

const TITLES = { DRW: 'CLAIM DUTY BACK', FNL: 'CLAIM FOR REFUSED GOODS', EDF: 'CLAIM EXPORT SUPPORT' }
const HINTS = {
  DRW: 'Only duty that was really paid can be asked back, for drawback imports whose goods were used in an export that customs has released. Record the payment under PAID DUTY and link the export under EXPORT CONSUMPTION.',
  FNL: 'Goods imported for home use get no drawback. Their duty comes back only for goods that were refused for their quality, returned, and proven to have left the country.',
  EDF: 'The rate comes from the programme of the authority. The same export value can be claimed once in a programme.',
}

export function ClaimWindow({ m, home }: { m: Claims; home: Home }) {
  const { row: f, change, close } = m.claim
  if (!f) return null
  return (
    <FormWindow title={TITLES[f.module]} busy={m.busy} close={close} save={() => m.saveClaim(f)}>
      <Head f={f} set={part => change(x => ({ ...x, ...part }))} home={home} />
      <Hint>{HINTS[f.module]}</Hint>
      {f.module === 'EDF' && (
        <Hint>
          Goods exported under a registered trademark of your organization get more. Enter your trademarks under SUPPORT
          PROGRAMMES.
        </Hint>
      )}
      {f.module === 'DRW' && <Hint>Goods that left again unchanged are recorded under EXPORTED AGAIN.</Hint>}
      <Lines m={m} f={f} home={home} />
    </FormWindow>
  )
}
