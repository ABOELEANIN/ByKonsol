import { C, Td, Th } from '@/shared/ui/kit'
import { Value } from '@/shared/ui/register'
import { blockOf, OWN_LINES } from '../lib/block'
import { compared, shown, type Defect, type FullRun, type Result, type Step } from '../lib/evidence'
import { State } from './parts'

/** The result of each step under the step itself */
function StepTable({ steps }: { steps: Step[] }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {['STEP', 'FIELD', 'EXPECTED', 'ACTUAL', 'DIFFERENCE'].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {steps.flatMap(s =>
            compared(s).map((c, i) => (
              <tr key={`${s.n} ${c.field}`}>
                <Td style={{ color: C.text }}>
                  <Value>{i === 0 ? `${s.n}. ${s.actor}: ${s.action}` : ''}</Value>
                </Td>
                <Td>
                  <Value>{c.field}</Value>
                </Td>
                <Td>
                  <Value>{shown(c.expected)}</Value>
                </Td>
                <Td>
                  <Value>{shown(c.actual)}</Value>
                </Td>
                <Td style={{ color: c.same ? C.green : C.red, fontWeight: c.same ? 400 : 700 }}>
                  <Value>{c.difference}</Value>
                </Td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  )
}

const OWN_WORDS = ['PURPOSE', 'OUTCOME']
type Props = { run: FullRun; result: Result; defects: Defect[]; paper?: boolean; open?: boolean }
/** Everything about one test in one place, in a fixed order: from its name to what was corrected */
export function TestBlock({ run, result, defects, paper, open }: Props) {
  const parts = blockOf(run, result, defects)
  const body = (
    <dl style={{ margin: 0, padding: '10px 16px', display: 'grid', gridTemplateColumns: '130px 1fr', gap: '8px 14px' }}>
      {parts.map(p => (
        <div key={p.head} style={{ display: 'contents' }}>
          <dt style={{ color: C.faint, fontSize: 11 }}>{p.head}</dt>
          <dd style={{ margin: 0, color: C.sec, fontSize: 12.5, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
            {p.lines.map((l, i) => (
              <div
                key={`${i} ${l}`}
                translate={OWN_WORDS.includes(p.head) || OWN_LINES.includes(l) ? undefined : 'no'}
                dir="auto"
              >
                {l}
              </div>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  )
  if (paper)
    return (
      <section style={{ breakInside: 'avoid-page', borderBottom: '1px solid #999', padding: '8px 0' }}>
        <h2 style={{ fontSize: 14, margin: '0 0 4px' }}>
          <span translate="no">{result.test_id}</span> · <span>{result.test.title}</span> · <span>{result.status}</span>
        </h2>
        {body}
      </section>
    )
  const frame = { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, marginTop: 10 }
  return (
    <details open={open || result.status !== 'VERIFIED PASS'} style={frame}>
      <summary style={{ padding: '12px 16px', cursor: 'pointer', color: C.text, fontSize: 13, fontWeight: 600 }}>
        <Value>{result.test_id}</Value> · <span>{result.test.title}</span> <State>{result.status}</State>
      </summary>
      <StepTable steps={result.steps} />
      {body}
    </details>
  )
}
