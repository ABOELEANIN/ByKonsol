import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, Table, Typed, Value } from '@/shared/ui/register'
import type { Claims } from '../hooks/useClaims'
import type { Home } from '../lib/claims'
import {
  trademarkForm,
  trademarkRatesForm,
  withTrademarkRate,
  type TrademarkForm,
  type TrademarkRatesForm,
} from '../lib/trademarks'
import { FormWindow } from './parts'

type Props = { m: Claims; home: Home }
const nameOf = (s: { regulation: string; article: string | null }) =>
  s.article ? `${s.regulation} · ${s.article}` : s.regulation

/** What the support adds for goods under an own registered trademark, by the day of the export */
function Incentive({ m, home }: Props) {
  return (
    <Card
      title="INCENTIVE FOR AN OWN TRADEMARK"
      right={
        home.is_admin && (
          <Btn small onClick={() => m.trademarkRates.open(trademarkRatesForm(home.trademark_rates))}>
            EDIT RATES
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Added to the rate of the programme, in % of the value claimed. The day customs released the export decides.
        </Hint>
      </div>
      {!home.trademark_rates.length ? (
        <Empty>No rates yet.</Empty>
      ) : (
        <Table heads={['EXPORTS RELEASED', 'RATE %', 'LEGAL SOURCE']}>
          {home.trademark_rates.map(r => (
            <tr key={r.id}>
              <Td style={nowrap}>
                <Value>
                  {r.exports_from || '…'} – {r.exports_to || '…'}
                </Value>
              </Td>
              <Td>
                <Value>{r.rate_pct} %</Value>
              </Td>
              <Td>
                <Value>{nameOf(r)}</Value>
                {!r.confirmed && (
                  <div>
                    <Badge color={C.amber}>Not confirmed</Badge>
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

/** The trademarks that are registered for the organization */
function Own({ m, home }: Props) {
  return (
    <Card
      title="OWN TRADEMARKS"
      right={
        <Btn small onClick={() => m.trademark.open(trademarkForm())}>
          + NEW TRADEMARK
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Only trademarks that are registered for your organization. Goods whose BRAND in Goods & Services has the same
          name are taken as exported under it.
        </Hint>
      </div>
      {!home.trademarks.length ? (
        <Empty>No trademarks yet.</Empty>
      ) : (
        <Table list="own-trademarks" heads={['TRADEMARK', 'REGISTRATION NUMBER', 'REGISTERED WITH', 'VALID', '']}>
          {home.trademarks.map(t => (
            <tr key={t.id}>
              <Td style={{ color: C.text }}>
                <Value>{t.name}</Value>
                <div style={{ color: C.faint, fontSize: 12 }}>
                  <Typed>{t.note || ''}</Typed>
                </div>
              </Td>
              <Td>
                <Value>{t.registration_no}</Value>
              </Td>
              <Td>
                <Value>{t.registered_with || '—'}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {t.registered_on} – {t.valid_to || '…'}
                </Value>
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => m.trademark.open(trademarkForm(t))}>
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

function TrademarkWindow({ m }: { m: Claims }) {
  const { row: f, change, close } = m.trademark
  if (!f) return null
  const box = (key: keyof TrademarkForm, more: object) => (
    <Input value={f[key]} onChange={e => change(x => ({ ...x, [key]: e.target.value }))} {...more} />
  )
  return (
    <FormWindow
      title={f.id ? 'EDIT TRADEMARK' : 'NEW TRADEMARK'}
      busy={m.busy}
      close={close}
      save={() => m.saveTrademark(f)}
    >
      <div style={grid}>
        <Field label="TRADEMARK" required>
          {box('name', { maxLength: 200 })}
        </Field>
        <Field label="REGISTRATION NUMBER" required>
          {box('registration_no', { maxLength: 100 })}
        </Field>
        <Field label="REGISTERED WITH">{box('registered_with', { maxLength: 200 })}</Field>
        <Field label="REGISTERED ON" required>
          {box('registered_on', { type: 'date' })}
        </Field>
        <Field label="VALID UNTIL">{box('valid_to', { type: 'date' })}</Field>
        <Field label="NOTE">{box('note', { maxLength: 2000 })}</Field>
      </div>
    </FormWindow>
  )
}

function RatesWindow({ m, home }: Props) {
  const { row: f, change, close } = m.trademarkRates
  if (!f) return null
  const set = (id: number, part: Partial<TrademarkRatesForm['rates'][number]>) =>
    change(x => ({ rates: x.rates.map(r => (r.id === id ? { ...r, ...part } : r)) }))
  const sources = home.sources.filter(s => s.module === 'EDF').map(s => ({ value: s.id, label: nameOf(s) }))
  return (
    <FormWindow title="INCENTIVE FOR AN OWN TRADEMARK" busy={m.busy} close={close} save={() => m.saveTrademarkRates(f)}>
      <Hint>A claim that was saved with another rate has to be saved again before it goes on.</Hint>
      <Table heads={['EXPORTS RELEASED FROM', 'EXPORTS RELEASED UNTIL', 'RATE %', 'LEGAL SOURCE', '']}>
        {f.rates.map(r => (
          <tr key={r.id}>
            {(['exports_from', 'exports_to'] as const).map(key => (
              <Td key={key}>
                <Input
                  type="date"
                  aria-label={key === 'exports_from' ? 'Exports released from' : 'Exports released until'}
                  value={r[key]}
                  onChange={e => set(r.id, { [key]: e.target.value })}
                />
              </Td>
            ))}
            <Td>
              <Input
                type="number"
                min={0}
                max={100}
                step="any"
                aria-label="Rate %"
                value={r.rate_pct}
                onChange={e => set(r.id, { rate_pct: e.target.value })}
              />
            </Td>
            <Td>
              <Select
                aria-label="Legal source"
                value={r.source_id}
                onChange={source_id => set(r.id, { source_id })}
                placeholder="Choose"
                options={sources}
              />
            </Td>
            <Td>
              <Btn small variant="ghost" onClick={() => change(x => ({ rates: x.rates.filter(y => y.id !== r.id) }))}>
                REMOVE
              </Btn>
            </Td>
          </tr>
        ))}
      </Table>
      <div style={{ margin: '8px 0 14px' }}>
        <Btn small variant="ghost" onClick={() => change(withTrademarkRate)}>
          + RATE
        </Btn>
      </div>
    </FormWindow>
  )
}

/** The trademark incentive with its windows, under the programmes */
export const Trademarks = (p: Props) => (
  <>
    <div style={{ height: 14 }} />
    <Own {...p} />
    <div style={{ height: 14 }} />
    <Incentive {...p} />
    <TrademarkWindow m={p.m} />
    <RatesWindow {...p} />
  </>
)
