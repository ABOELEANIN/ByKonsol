'use client'
import { C, Panel, Td, Th, exo } from '@/shared/ui/kit'
import { DOMAIN_NAMES, WIDE, pct, type Dash } from './legal-shared'

export function Phases({ d }: { d: Dash }) {
  return (
    <Panel id="lex-phases" style={WIDE} title="BACKFILL COVERAGE BY PERIOD">
      <div style={{ padding: '10px 16px', fontFamily: exo, fontSize: 13, color: C.faint }}>
        Now working on phase {d.state?.backfill?.phase ?? 1}
        {d.state?.backfill?.year ? ` · ${d.state.backfill.year}` : ''}
        {d.state?.backfill?.type ? ` · ${d.state.backfill.type}` : ''}. A percentage appears only when the expected
        total has a stated basis.
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>PHASE</Th>
            <Th>PERIOD</Th>
            <Th>REGISTERED</Th>
            <Th>EXPECTED</Th>
            <Th>REGISTRY COVERAGE</Th>
            <Th>FULL TEXT</Th>
          </tr>
        </thead>
        <tbody>
          {d.phases.map(p => (
            <tr key={p.phase}>
              <Td>{p.phase}</Td>
              <Td>{p.label}</Td>
              <Td>{p.registered}</Td>
              <Td>
                {p.estimate?.total ? (
                  <span title={p.estimate.basis}>
                    {p.estimate.total}{' '}
                    <span style={{ color: C.faint, fontSize: 12 }}>({p.estimate.basis || 'no basis'})</span>
                  </span>
                ) : (
                  <span style={{ color: C.faint }}>unknown</span>
                )}
              </Td>
              <Td>{p.estimate?.total && p.estimate?.basis ? pct(p.registered, p.estimate.total) : '—'}</Td>
              <Td>
                {p.full_text}{' '}
                <span style={{ color: C.faint, fontSize: 12 }}>({pct(p.full_text, p.registered)} of registered)</span>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

export function Domains({ d }: { d: Dash }) {
  return (
    <Panel id="lex-domains" title="FULL-TEXT COVERAGE BY DOMAIN">
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>DOMAIN</Th>
            <Th>REGISTERED</Th>
            <Th>IN FORCE</Th>
            <Th>IN FORCE WITH FULL TEXT</Th>
            <Th>ALL WITH FULL TEXT</Th>
          </tr>
        </thead>
        <tbody>
          {d.domains.map(x => (
            <tr key={x.domain}>
              <Td>
                <b>{x.domain}</b> · {DOMAIN_NAMES[x.domain]}
              </Td>
              <Td>{x.registered}</Td>
              <Td>{x.in_force}</Td>
              <Td>
                {x.in_force_full_text}{' '}
                <span style={{ color: C.faint, fontSize: 12 }}>({pct(x.in_force_full_text, x.in_force)})</span>
              </Td>
              <Td>{x.full_text}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}
