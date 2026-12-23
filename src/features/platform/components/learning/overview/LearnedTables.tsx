import { Badge, C, Empty, Panel, Td, Th, mono } from '@/shared/ui/kit'
import { confidence, hrs, stillNeeded, type Dash } from '../../../lib/aiManager'
import { Footnote, WIDE, when } from './parts'

const LEVEL_COLOR = { HIGH: C.green, MEDIUM: C.amber, LOW: C.faint }
const STATE_COLOR = { stable: C.green, volatile: C.amber, thin: C.faint }

/** What is known about each organization */
export function BrainsPanel({ companies }: { companies: Dash['companies'] }) {
  return (
    <Panel title="ORGANIZATION BRAINS" style={WIDE}>
      {companies.length === 0 ? (
        <Empty>NO PORTAL CUSTOMER ORGANIZATIONS</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>ORGANIZATION</Th>
                <Th>CONFIDENCE</Th>
                <Th>SHIPMENTS CLOSED</Th>
                <Th>SHIPMENTS SEEN</Th>
                <Th>FACTS</Th>
                <Th>BENCHMARKS</Th>
                <Th>EXTERNAL ORGANIZATION PROFILES</Th>
                <Th>READY FOR WHISPERS</Th>
                <Th>LAST LEARNED</Th>
              </tr>
            </thead>
            <tbody>
              {companies.map(c => {
                const level = confidence(c.closed)
                const needs = stillNeeded(c.closed)
                return (
                  <tr key={c.id}>
                    <Td style={{ color: C.text }}>{c.name}</Td>
                    <Td>
                      <Badge color={LEVEL_COLOR[level]}>{level}</Badge>
                    </Td>
                    <Td>{c.closed}</Td>
                    <Td>{c.shipments_seen}</Td>
                    <Td>{c.facts}</Td>
                    <Td>{c.benchmarks}</Td>
                    <Td>{c.stakeholders}</Td>
                    <Td>
                      {needs === 0 ? (
                        <Badge color={C.green}>YES</Badge>
                      ) : (
                        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>needs {needs} more</span>
                      )}
                    </Td>
                    <Td style={{ fontFamily: mono, fontSize: 12 }}>{when(c.last_learned)}</Td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <Footnote>
        Confidence: LOW under 10 closed shipments · MEDIUM 10–29 · HIGH 30+. Nothing is ever shown to an organization
        below 10.
      </Footnote>
    </Panel>
  )
}

/** How long steps take, and how sure that is */
export function QualityPanel({ quality }: { quality: Dash['quality'] }) {
  return (
    <Panel title="LEARNING QUALITY · PROCESS TIMINGS" style={WIDE}>
      {quality.length === 0 ? (
        <Empty>NO TIMINGS LEARNED YET · THEY APPEAR AS STEPS AND SHIPMENTS FINISH</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>ORGANIZATION</Th>
                <Th>WHAT</Th>
                <Th>SAMPLES</Th>
                <Th>TYPICAL</Th>
                <Th>SLOW (P90)</Th>
                <Th>STATE</Th>
                <Th></Th>
              </tr>
            </thead>
            <tbody>
              {quality.map((q, i) => (
                <tr key={i}>
                  <Td>{q.company}</Td>
                  <Td style={{ color: C.text }}>
                    {q.label} <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{q.scope}</span>
                  </Td>
                  <Td>{q.n}</Td>
                  <Td>{hrs(q.mean_hours)}</Td>
                  <Td>{hrs(q.p90_hours)}</Td>
                  <Td>
                    <Badge color={STATE_COLOR[q.state]}>{q.state.toUpperCase()}</Badge>
                  </Td>
                  <Td>{q.anomaly && <Badge color={C.red}>ANOMALY · CHECK</Badge>}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Footnote>
        THIN = under 10 samples, never surfaced. VOLATILE = still swinging, keep learning. ANOMALY = a recent value is
        over 3× the usual slow case.
      </Footnote>
    </Panel>
  )
}
