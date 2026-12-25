import { Badge, Btn, C, Empty, Field, inputStyle, Select, Td, TextArea } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, nowrap, Table, Value } from '@/shared/ui/register'
import { usePairs } from '../hooks/usePairs'
import { labelIn, type Source } from '../lib/claims'
import { ANSWERS, needsSource, openPairs, REGIMES, type Pair, type SharedExport } from '../lib/pairs'
import { FormWindow } from './parts'

const COLOR: Record<string, string> = { EXCLUSIVE: C.red, COMPATIBLE: C.green, INDEPENDENT: C.faint }
const Answer = ({ code }: { code: string }) => <Badge color={COLOR[code] ?? C.amber}>{labelIn(ANSWERS, code)}</Badge>
const Two = ({ of }: { of: { module_a: string; module_b: string } }) => (
  <>
    <span>{labelIn(REGIMES, of.module_a)}</span> + <span>{labelIn(REGIMES, of.module_b)}</span>
  </>
)

function Exports({ list }: { list: SharedExport[] }) {
  return (
    <Card title="EXPORTS THAT ARE USED MORE THAN ONCE">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The same export may support a claim, a proof of origin and a cost. Its goods leave the stock once, and each
          claim has its own balance.
        </Hint>
      </div>
      {list.length === 0 ? (
        <Empty>No export is used more than once.</Empty>
      ) : (
        <Table heads={['EXPORT DECLARATION', 'GOODS', 'USED FOR', 'TO CHECK']}>
          {list.map(x => (
            <tr key={x.id}>
              <Td style={{ ...nowrap, color: C.text }}>
                <Value>{x.declaration_no || '—'}</Value>
              </Td>
              <Td>
                <Value>{x.item_code || '—'}</Value>
              </Td>
              <Td>
                {x.uses.map(u => (
                  <div key={u.module}>
                    <span>{labelIn(REGIMES, u.module)}</span> <Value>{u.refs.join(', ')}</Value>
                  </div>
                ))}
              </Td>
              <Td>
                {openPairs(x).map(p => (
                  <div key={p.module_a + p.module_b} style={{ marginBottom: 4 }}>
                    <Answer code={p.answer} /> <Two of={p} />
                  </div>
                ))}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function PairWindow({ m, sources }: { m: ReturnType<typeof usePairs>; sources: Source[] }) {
  const { row: p, change, close } = m.pair
  if (!p) return null
  const set = (part: Partial<Pair>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow title="WHAT GOES TOGETHER" busy={m.busy} close={close} save={() => m.save(p)}>
      <div style={{ color: C.text, marginBottom: 12 }}>
        <Two of={p} />
      </div>
      <Field label="ANSWER" required>
        <Select value={p.answer} onChange={answer => set({ answer })} options={ANSWERS} />
      </Field>
      <Field label="LEGAL SOURCE" required={needsSource(p.answer)}>
        <Select
          value={p.source_id ?? ''}
          onChange={source_id => set({ source_id })}
          options={[
            { value: '', label: 'None' },
            ...sources.map(s => ({ value: s.id, label: s.regulation + (s.article ? ` · ${s.article}` : '') })),
          ]}
        />
      </Field>
      <Field label="REASON" required>
        <TextArea
          style={inputStyle}
          value={p.why}
          maxLength={2000}
          rows={4}
          onChange={e => set({ why: e.target.value })}
        />
      </Field>
      <Hint>When two exclude each other, the app refuses the second one for the same export.</Hint>
    </FormWindow>
  )
}

/** Which regimes and claims may use the same export, and the exports where that has to be looked at */
export function Pairs({ sources, flash }: { sources: Source[]; flash: (msg: string, ok?: boolean) => void }) {
  const m = usePairs(flash)
  if (!m.home) return <Waiting why={m.why} again={m.load} />
  const { is_admin, pairs, exports } = m.home
  return (
    <>
      <Exports list={exports} />
      <Card title="WHICH REGIMES GO TOGETHER">
        <div style={{ padding: '10px 14px' }}>
          <Hint>The list is the same for every organization. An answer in law needs its legal source.</Hint>
        </div>
        <Table list="pairs" heads={['PAIR', 'ANSWER', 'REASON', 'LEGAL SOURCE', '']}>
          {pairs.map(p => (
            <tr key={p.id}>
              <Td style={{ color: C.text }}>
                <Two of={p} />
              </Td>
              <Td style={nowrap}>
                <Answer code={p.answer} />
              </Td>
              <Td>{p.why}</Td>
              <Td>
                <Value>{p.source || '—'}</Value>
                {p.source && !p.verified_on && <div style={{ color: C.amber, fontSize: 12 }}>Not confirmed</div>}
              </Td>
              <Td>
                {is_admin && (
                  <Btn small variant="ghost" onClick={() => m.pair.open(p)}>
                    EDIT
                  </Btn>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      <PairWindow m={m} sources={sources} />
    </>
  )
}
