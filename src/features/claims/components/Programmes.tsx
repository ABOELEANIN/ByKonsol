import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Badge, Btn, C, Empty, Field, Input, inputStyle, Select, Td, TextArea } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, Table, Tick, Typed, Value, Word } from '@/shared/ui/register'
import type { Claims } from '../hooks/useClaims'
import { money, type Home } from '../lib/claims'
import { programmeForm, withRate, type Programme, type ProgrammeForm, type RateForm } from '../lib/programmes'
import { FormWindow } from './parts'
import { Trademarks } from './Trademarks'

/** The countries and the money from abroad that a programme asks for */
const Asks = ({ g }: { g: Programme }) => (
  <>
    {g.markets && (
      <div style={{ fontSize: 12 }}>
        <Word>Only exports to</Word>: <Value>{g.markets.join(', ')}</Value>
      </div>
    )}
    {g.collected_pct !== null && (
      <div style={{ fontSize: 12 }}>
        <Word>Money from abroad before a claim is sent</Word>: <Value>{g.collected_pct} %</Value>
      </div>
    )}
    {g.local_pct !== null && (
      <div style={{ fontSize: 12 }}>
        <Word>Local share of the goods</Word>: <Value>{g.local_pct} %</Value>
      </div>
    )}
  </>
)

function Row({ g, edit }: { g: Programme; edit?: () => void }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{g.name}</Value>
        {g.council && (
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Value>{g.council}</Value>
          </div>
        )}
        <Asks g={g} />
        {g.without_zones && <Hint>Without exports from a zone</Hint>}
        {g.conditions && (
          <div style={{ color: C.faint, fontSize: 12, whiteSpace: 'pre-line' }}>
            <Typed>{g.conditions}</Typed>
          </div>
        )}
      </Td>
      <Td>
        {g.rates.map(r => (
          <div key={r.sector + r.hs_prefix}>
            <Value>
              {r.sector}
              {r.hs_prefix ? ` (HS ${r.hs_prefix})` : ''}: {r.rate_pct} %
            </Value>
          </div>
        ))}
      </Td>
      <Td style={nowrap}>
        <Value>
          {g.exports_from} – {g.exports_to || '…'}
        </Value>
      </Td>
      <Td style={nowrap}>
        <Value>{g.apply_by || '—'}</Value>
      </Td>
      <Td style={num}>
        <Value>{g.ceiling === null ? '—' : `${money(g.ceiling)} ${g.currency}`}</Value>
      </Td>
      <Td>
        <Typed>{g.article ? `${g.regulation} · ${g.article}` : g.regulation}</Typed>
        {!g.verified_on && (
          <div>
            <Badge color={C.amber}>Not confirmed</Badge>
          </div>
        )}
      </Td>
      <Td>
        {edit && (
          <Btn small variant="ghost" onClick={edit}>
            EDIT
          </Btn>
        )}
      </Td>
    </tr>
  )
}

/** The support programmes of the authorities, the same for every organization */
function Programmes({ m, home }: { m: Claims; home: Home }) {
  return (
    <Card
      title="SUPPORT PROGRAMMES"
      right={
        home.is_admin && (
          <Btn small onClick={() => m.programme.open(programmeForm())}>
            + NEW PROGRAMME
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The list is the same for every organization. A claim for a programme of the list takes only its rates, its
          days and its limit. Other programmes can still be typed in the claim.
        </Hint>
      </div>
      {home.programmes.length === 0 ? (
        <Empty>No support programmes yet. A portal admin enters them from the papers of the authority.</Empty>
      ) : (
        <Table
          list="support-programmes"
          heads={['SUPPORT PROGRAMME', 'RATES', 'EXPORTS RELEASED', 'APPLY BY', 'LIMIT', 'LEGAL SOURCE', '']}
        >
          {home.programmes.map(g => (
            <Row key={g.id} g={g} edit={home.is_admin ? () => m.programme.open(programmeForm(g)) : undefined} />
          ))}
        </Table>
      )}
    </Card>
  )
}

type Set = (part: Partial<ProgrammeForm>) => void

function Rates({ f, set }: { f: ProgrammeForm; set: Set }) {
  const box = (r: RateForm, key: Exclude<keyof RateForm, 'id'>, name: string, more: object) => (
    <Input
      aria-label={name}
      value={r[key]}
      onChange={e => set({ rates: f.rates.map(x => (x.id === r.id ? { ...x, [key]: e.target.value } : x)) })}
      {...more}
    />
  )
  return (
    <>
      <Table heads={['SECTOR', 'HS CODE STARTS WITH', 'RATE %', '']}>
        {f.rates.map(r => (
          <tr key={r.id}>
            <Td>{box(r, 'sector', 'Sector', { maxLength: 200 })}</Td>
            <Td>{box(r, 'hs_prefix', 'HS code starts with', { maxLength: 14, placeholder: 'Empty = any goods' })}</Td>
            <Td>{box(r, 'rate_pct', 'Rate %', { type: 'number', min: 0, max: 100, step: 'any' })}</Td>
            <Td>
              <Btn small variant="ghost" onClick={() => set({ rates: f.rates.filter(x => x.id !== r.id) })}>
                REMOVE
              </Btn>
            </Td>
          </tr>
        ))}
      </Table>
      <div style={{ margin: '8px 0 14px' }}>
        <Btn small variant="ghost" onClick={() => set(withRate(f))}>
          + RATE
        </Btn>
      </div>
    </>
  )
}

function ProgrammeWindow({ m, home }: { m: Claims; home: Home }) {
  const { row: f, change, close } = m.programme
  if (!f) return null
  const set: Set = part => change(x => ({ ...x, ...part }))
  const day = (key: 'exports_from' | 'exports_to' | 'apply_by') => (
    <Input type="date" value={f[key]} onChange={e => set({ [key]: e.target.value })} />
  )
  return (
    <FormWindow
      title={f.id ? 'EDIT PROGRAMME' : 'NEW PROGRAMME'}
      busy={m.busy}
      close={close}
      save={() => m.saveProgramme(f)}
    >
      <Hint>Enter only what a paper of the authority says. When a claim uses the programme, its rates stay.</Hint>
      <div style={grid}>
        <Field label="SUPPORT PROGRAMME" required>
          <Input value={f.name} maxLength={200} onChange={e => set({ name: e.target.value })} />
        </Field>
        <Field label="LEGAL SOURCE" required>
          <Select
            value={f.source_id}
            onChange={source_id => set({ source_id })}
            placeholder="Choose"
            options={home.sources
              .filter(s => s.module === 'EDF')
              .map(s => ({ value: s.id, label: s.article ? `${s.regulation} · ${s.article}` : s.regulation }))}
          />
        </Field>
        <Field label="EXPORTS RELEASED FROM" required>
          {day('exports_from')}
        </Field>
        <Field label="EXPORTS RELEASED UNTIL">{day('exports_to')}</Field>
        <Field label="APPLY BY">{day('apply_by')}</Field>
        <Field label="LIMIT PER ORGANIZATION">
          <Input type="number" min={0} step="any" value={f.ceiling} onChange={e => set({ ceiling: e.target.value })} />
        </Field>
        <Field label="CURRENCY">
          <CurrencySelect style={inputStyle} value={f.currency} onChange={currency => set({ currency })} />
        </Field>
        <Field label="EXPORT COUNCIL">
          <Input value={f.council} maxLength={200} onChange={e => set({ council: e.target.value })} />
        </Field>
        <Field label="ONLY EXPORTS TO">
          <Input
            value={f.markets}
            maxLength={400}
            placeholder="Country codes, for example KE, ZA"
            onChange={e => set({ markets: e.target.value })}
          />
        </Field>
        <Field label="MONEY FROM ABROAD, % OF THE VALUE">
          <Input
            type="number"
            min={0}
            max={100}
            step="any"
            value={f.collected_pct}
            onChange={e => set({ collected_pct: e.target.value })}
          />
        </Field>
        <Field label="LOCAL SHARE OF THE GOODS, % OF THE VALUE">
          <Input
            type="number"
            min={0}
            max={100}
            step="any"
            value={f.local_pct}
            onChange={e => set({ local_pct: e.target.value })}
          />
        </Field>
      </div>
      <Tick on={f.without_zones} set={without_zones => set({ without_zones })}>
        The programme leaves out exports from a zone
      </Tick>
      <div style={{ height: 12 }} />
      <Rates f={f} set={set} />
      <Field label="CONDITIONS">
        <TextArea
          style={inputStyle}
          value={f.conditions}
          maxLength={2000}
          rows={3}
          onChange={e => set({ conditions: e.target.value })}
        />
      </Field>
    </FormWindow>
  )
}

/** The tab with its window */
export const ProgrammesTab = (p: { m: Claims; home: Home }) => (
  <>
    <Programmes {...p} />
    <Trademarks {...p} />
    <ProgrammeWindow {...p} />
  </>
)
