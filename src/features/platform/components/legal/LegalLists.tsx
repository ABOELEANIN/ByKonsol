'use client'
import { Badge, Btn, C, Empty, Input, Panel, Td, Th, mono } from '@/shared/ui/kit'
import type { Legal } from '../../hooks/useLegal'
import { Link, Row, TIER_COLOR, WIDE, day, when, type Dash } from './legal-shared'
import { Inbox } from './LegalInbox'

export function Changes({ d }: { d: Dash }) {
  return (
    <Panel id="lex-changes" title="LAST 20 CHANGES">
      {d.changes.length === 0 ? (
        <Empty>NO CHANGES RECORDED YET</Empty>
      ) : (
        d.changes.map(c => (
          <Row key={c.id}>
            <span style={{ width: 110 }}>{day(c.at)}</span>
            <Badge color={TIER_COLOR[c.tier] || C.faint}>TIER {c.tier || '?'}</Badge>
            <Badge>{c.kind}</Badge>
            <span style={{ color: C.text, flex: '1 1 300px' }}>{c.summary}</span>
            <Link href={c.url}>source</Link>
          </Row>
        ))
      )}
    </Panel>
  )
}

export function Signals({ d }: { d: Dash }) {
  return (
    <Panel id="lex-signals" title={`UNCONFIRMED SIGNALS · ${d.signals.length}`}>
      {d.signals.length === 0 ? (
        <Empty>NO OPEN SIGNALS</Empty>
      ) : (
        d.signals.map(s => (
          <Row key={s.id}>
            <Badge color={TIER_COLOR[s.tier]}>TIER {s.tier}</Badge>
            <span dir="auto" style={{ color: C.text, flex: '1 1 300px' }}>
              {s.claim}
            </span>
            {s.would_confirm && <span style={{ color: C.faint }}>confirm via: {s.would_confirm}</span>}
            <span>{day(s.created_at)}</span>
            <Link href={s.source_url}>source</Link>
          </Row>
        ))
      )}
    </Panel>
  )
}

export function Questions({ m, d }: { m: Legal; d: Dash }) {
  return (
    <Panel id="lex-questions" title="OPEN QUESTIONS">
      <div style={{ padding: '10px 16px', display: 'flex', gap: 8, borderBottom: `1px solid ${C.border}` }}>
        <Input
          placeholder="Ask the researcher something to find out (goes to the top of the list)"
          value={m.ask}
          onChange={e => m.setAsk(e.target.value)}
          style={{ flex: 1 }}
        />
        <Btn onClick={m.addQuestion} disabled={m.asking || !m.ask.trim()}>
          ADD
        </Btn>
      </div>
      {d.questions.length === 0 ? (
        <Empty>NO OPEN QUESTIONS</Empty>
      ) : (
        d.questions.map(q => (
          <Row key={q.id}>
            <Badge>#{q.rank}</Badge>
            <span dir="auto" style={{ color: C.text, flex: '1 1 300px' }}>
              {q.question}
            </span>
            {q.would_answer && <span style={{ color: C.faint }}>{q.would_answer}</span>}
          </Row>
        ))
      )}
    </Panel>
  )
}

export function Gaps({ d }: { d: Dash }) {
  return (
    <Panel id="lex-gaps" title={`NUMBERING GAPS · ${d.gaps.length}`}>
      {d.gaps.length === 0 ? (
        <Empty>NO UNEXPLAINED GAPS</Empty>
      ) : (
        d.gaps.map(g => (
          <Row key={g.id}>
            <span style={{ width: 60 }}>{g.year}</span>
            <Badge>{g.type}</Badge>
            <span style={{ fontFamily: mono }}>{g.numbers}</span>
          </Row>
        ))
      )}
    </Panel>
  )
}

export function InboxPanel({ m, d, flash }: { m: Legal; d: Dash; flash: (msg: string, ok?: boolean) => void }) {
  return (
    <Panel id="lex-inbox" title="LEGAL INBOX">
      <Inbox supabase={m.supabase} flash={flash} onDone={m.load} />
      {d.inbox.map(x => (
        <Row key={x.id}>
          <Badge color={x.status === 'done' ? C.green : x.status === 'failed' ? C.red : C.amber}>{x.status}</Badge>
          <Badge>{x.kind}</Badge>
          <span dir="auto" style={{ color: C.text, flex: '1 1 260px' }}>
            {x.title || x.file_name || (x.content || x.url || '').slice(0, 90)}
          </span>
          {x.result && <span style={{ color: C.faint }}>{x.result}</span>}
          <span>{day(x.uploaded_at)}</span>
        </Row>
      ))}
    </Panel>
  )
}

export function Glossary({ m, count }: { m: Legal; count: number }) {
  const { glossary } = m
  return (
    <Panel
      id="lex-glossary"
      style={WIDE}
      title={`GLOSSARY · ${count}`}
      right={
        <Btn small variant="ghost" onClick={m.loadGlossary}>
          SHOW
        </Btn>
      }
    >
      {glossary === null ? (
        <Empty>PRESS SHOW TO LOAD THE TERMS</Empty>
      ) : glossary.length === 0 ? (
        <Empty>NO TERMS YET</Empty>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <Th>ENGLISH</Th>
              <Th>العربية</Th>
              <Th>FRANÇAIS</Th>
              <Th>MEANING</Th>
            </tr>
          </thead>
          <tbody>
            {glossary.map(g => (
              <tr key={g.id}>
                <Td>{g.term_en}</Td>
                <Td>
                  <span dir="rtl" lang="ar">
                    {g.term_ar}
                  </span>
                </Td>
                <Td>
                  <span lang="fr">{g.term_fr}</span>
                </Td>
                <Td>{g.definition}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}

export function Runs({ d }: { d: Dash }) {
  return (
    <Panel id="lex-runs" style={WIDE} title="RUN LOG">
      {d.runs.length === 0 ? (
        <Empty>NO RUNS YET · THE DAILY RESEARCH RUN STARTS WITH A BOOTSTRAP</Empty>
      ) : (
        d.runs.map(r => (
          <Row key={r.id}>
            <span style={{ width: 150 }}>{when(r.started_at)}</span>
            <Badge color={r.mode === 'bootstrap' ? C.purple : C.blue}>{r.mode}</Badge>
            <span>
              +{r.items_added} registered · +{r.depth2_added} full text · {r.searches} searches · {r.sources_polled}{' '}
              sources · {r.signals_resolved} signals
            </span>
            {!r.finished_at && <Badge color={C.amber}>RUNNING OR STOPPED</Badge>}
            {r.summary && <div style={{ flexBasis: '100%', whiteSpace: 'pre-wrap', color: C.faint }}>{r.summary}</div>}
          </Row>
        ))
      )}
    </Panel>
  )
}
