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
  withLine,
  type ClaimForm,
  type DutyLine,
  type ExportLine,
  type Home,
  type LineForm,
} from '../lib/claims'
import { grid, Hint, num, Table, Value } from '@/shared/ui/register'
import { FormWindow } from './parts'

type LineProps = { f: ClaimForm; mine: LineForm[]; setLine: (id: string, l: Partial<LineForm> | null) => void }
const Amount = (p: React.InputHTMLAttributes<HTMLInputElement>) => (
  <Input type="number" min={0} step="any" style={{ width: 140 }} {...p} />
)
const ownAmount = (mine: LineForm[], id: string, key: 'amount' | 'basis') =>
  Number(mine.find(l => l.declaration_line_id === id)?.[key]) || 0

/** Import lines with paid duty: only what released exports prove can be asked back */
function DutyLines({ rows, f, mine, setLine }: LineProps & { rows: DutyLine[] }) {
  return (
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
  )
}

/** Lines of released exports: the part of their value that is claimed, times the rate of the programme */
function ExportLines({ rows, f, mine, setLine }: LineProps & { rows: ExportLine[] }) {
  return (
    <Table heads={['EXPORT LINE', 'LEFT TO CLAIM', 'VALUE CLAIMED', 'RATE %', 'AMOUNT']}>
      {rows
        .filter(r => r.status === 'RELEASED')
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
                  onChange={e => setLine(r.line_id, e.target.value ? { basis: e.target.value } : null)}
                />
              </Td>
              <Td>
                <Amount
                  aria-label={`Rate for ${lineName(r)}`}
                  value={at?.rate_pct || ''}
                  max={100}
                  disabled={!at}
                  onChange={e => setLine(r.line_id, { rate_pct: e.target.value })}
                />
              </Td>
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
          <Input value={f.programme} maxLength={200} onChange={e => set({ programme: e.target.value })} />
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
  if (f.module === 'DRW')
    return rows.length ? (
      <DutyLines rows={rows as DutyLine[]} f={f} mine={mine} setLine={setLine} />
    ) : (
      <Empty>No import line with paid duty yet.</Empty>
    )
  return rows.length ? (
    <ExportLines rows={rows as ExportLine[]} f={f} mine={mine} setLine={setLine} />
  ) : (
    <Empty>No export declaration yet.</Empty>
  )
}

export function ClaimWindow({ m, home }: { m: Claims; home: Home }) {
  const { row: f, change, close } = m.claim
  if (!f) return null
  const duty = f.module === 'DRW'
  return (
    <FormWindow
      title={duty ? 'CLAIM DUTY BACK' : 'CLAIM EXPORT SUPPORT'}
      busy={m.busy}
      close={close}
      save={() => m.saveClaim(f)}
    >
      <Head f={f} set={part => change(x => ({ ...x, ...part }))} home={home} />
      <Hint>
        {duty
          ? 'Only duty that was really paid can be asked back, for goods used in an export that customs has released. Record the payment under PAID DUTY and link the export under EXPORT CONSUMPTION.'
          : 'The rate comes from the programme of the authority. The same export value can be claimed once in a programme.'}
      </Hint>
      <Lines m={m} f={f} home={home} />
    </FormWindow>
  )
}
