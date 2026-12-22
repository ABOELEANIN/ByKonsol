'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { lexDashboard, lexGlossary, lexMarkSeen, lexQuestionAdd } from '../../data/platform'
import { Badge, Btn, C, Empty, Input, PageHeader, Panel, Td, Th, errMsg, exo, mono, useToast } from '@/shared/ui/kit'
import { AiManagerTabs } from '../learning/AiManagerTabs'
import {
  PAGE,
  GRID,
  WIDE,
  GRID_CSS,
  LegalRow,
  Dash,
  DOMAIN_NAMES,
  TIER_COLOR,
  when,
  day,
  daysTo,
  pct,
  Stat,
  Row,
  Link,
  Heatmap,
  Growth,
} from './legal-shared'
import { Registry, Instrument } from './LegalRegistry'
import { Inbox, GiveLinks } from './LegalInbox'
import { SourcesEditor, QueriesEditor } from './LegalSources'
import { EngineCard } from './LegalEngine'

export default function LegalClient() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const [d, setD] = useState<Dash | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [glossary, setGlossary] = useState<LegalRow[] | null>(null)
  const [ask, setAsk] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await lexDashboard(supabase)
    if (error) flash(errMsg(error), false)
    else setD(data)
  }, [supabase]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load()
  }, [load])
  const markSeen = async () => {
    await lexMarkSeen(supabase)
    load()
  }
  const loadGlossary = async () => {
    const { data } = await lexGlossary(supabase)
    setGlossary(data || [])
  }
  const addQuestion = async () => {
    const { error } = await lexQuestionAdd(supabase, { p_question: ask, p_would_answer: null })
    if (error) flash(errMsg(error), false)
    else {
      setAsk('')
      flash('Question queued at the top for the next run')
      load()
    }
  }

  if (!d)
    return (
      <div style={{ padding: 32 }}>
        {toast}
        <Empty>LOADING…</Empty>
      </div>
    )
  const t = d.totals || {}
  const lastRun = d.runs[0]
  const upcoming = d.deadlines.filter(x => daysTo(x.due_date) >= 0)

  return (
    <div style={PAGE}>
      <style dangerouslySetInnerHTML={{ __html: GRID_CSS }} />
      {toast}
      <PageHeader
        kicker="PLATFORM OWNER ONLY"
        title="AI LOGISTICS MANAGER"
        sub="LEGAL & REGULATORY INTELLIGENCE · EGYPT 1952 → TODAY · ARABIC · ENGLISH · FRENCH · SILENT"
        right={
          <Btn variant="ghost" onClick={load}>
            REFRESH
          </Btn>
        }
      />
      <AiManagerTabs active="legal" />

      <div className="ai-grid" style={GRID}>
        <div style={WIDE}>
          <EngineCard supabase={supabase} flash={flash} onRunEnded={load} />
        </div>
        <GiveLinks supabase={supabase} flash={flash} items={d.inbox} onDone={load} />
        {upcoming.length > 0 && (
          <Panel id="lex-deadlines" title={`DEADLINES · ${upcoming.length}`}>
            {upcoming.map(x => {
              const n = daysTo(x.due_date)
              return (
                <Row key={x.id}>
                  <Badge color={n <= 7 ? C.red : n <= 30 ? C.amber : C.blue}>{n === 0 ? 'TODAY' : `${n} DAYS`}</Badge>
                  <span style={{ color: C.text, flex: '1 1 300px' }}>{x.what}</span>
                  <span>{day(x.due_date)}</span>
                  {x.inst_id && (
                    <a
                      onClick={() => setOpenId(x.inst_id)}
                      style={{ cursor: 'pointer', color: C.blue, fontFamily: mono, fontSize: 12 }}
                    >
                      {x.inst_id}
                    </a>
                  )}
                  <Link href={x.source_url}>source</Link>
                </Row>
              )
            })}
          </Panel>
        )}

        <Panel
          id="lex-since"
          title={`WHAT CHANGED SINCE ${d.seen_at ? day(d.seen_at).toUpperCase() : 'THE START'} · ${d.since.length}`}
          right={
            d.since.length > 0 ? (
              <Btn small variant="ghost" onClick={markSeen}>
                MARK AS SEEN
              </Btn>
            ) : undefined
          }
        >
          {d.since.length === 0 ? (
            <Empty>NOTHING NEW</Empty>
          ) : (
            d.since.map(c => (
              <Row key={c.id}>
                <Badge color={TIER_COLOR[c.tier] || C.faint}>TIER {c.tier || '?'}</Badge>
                <Badge>{c.kind}</Badge>
                <span style={{ color: C.text, flex: '1 1 300px' }}>{c.summary}</span>
                {c.inst_id && (
                  <a
                    onClick={() => setOpenId(c.inst_id)}
                    style={{ cursor: 'pointer', color: C.blue, fontFamily: mono, fontSize: 12 }}
                  >
                    {c.inst_id}
                  </a>
                )}
                <span>{day(c.at)}</span>
                <Link href={c.url}>source</Link>
              </Row>
            ))
          )}
        </Panel>

        <Panel id="lex-totals" style={WIDE} title="KNOWLEDGE BASE">
          <div style={{ display: 'flex', flexWrap: 'wrap' }}>
            <Stat
              label="REGISTERED"
              value={t.registered ?? 0}
              note="every instrument found (depth 1)"
              color={C.purple}
            />
            <Stat label="FULL-TEXT NOTES" value={t.depth2 ?? 0} note="counted separately (depth 2)" color={C.green} />
            <Stat label="TOPICS" value={t.topics ?? 0} />
            <Stat label="GLOSSARY" value={t.glossary ?? 0} note="AR · EN · FR" />
            <Stat
              label="OPEN SIGNALS"
              value={t.signals_open ?? 0}
              note={`${t.signals_resolved ?? 0} resolved`}
              color={C.amber}
            />
            <Stat
              label="RUNS"
              value={t.runs ?? 0}
              note={lastRun ? `last ${when(lastRun.started_at)}` : 'not run yet'}
            />
          </div>
          {lastRun?.summary && (
            <div
              style={{
                padding: '12px 16px',
                borderTop: `1px solid ${C.border}`,
                fontFamily: exo,
                fontSize: 13,
                color: C.sec,
                whiteSpace: 'pre-wrap',
              }}
            >
              {lastRun.summary}
            </div>
          )}
        </Panel>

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
                    <span style={{ color: C.faint, fontSize: 12 }}>
                      ({pct(p.full_text, p.registered)} of registered)
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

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

        <Panel id="lex-growth" title="GROWTH">
          <Growth points={d.growth} />
        </Panel>
        <Panel id="lex-heat" style={WIDE} title="INSTRUMENTS BY YEAR AND TYPE · 1952 → TODAY">
          <Heatmap cells={d.heatmap} />
        </Panel>

        <Panel id="lex-registry" style={WIDE} title="REGISTRY">
          <Registry supabase={supabase} flash={flash} open={setOpenId} />
        </Panel>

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

        <Panel id="lex-questions" title="OPEN QUESTIONS">
          <div style={{ padding: '10px 16px', display: 'flex', gap: 8, borderBottom: `1px solid ${C.border}` }}>
            <Input
              placeholder="Ask the researcher something to find out (goes to the top of the list)"
              value={ask}
              onChange={e => setAsk(e.target.value)}
              style={{ flex: 1 }}
            />
            <Btn onClick={addQuestion} disabled={!ask.trim()}>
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

        <Panel id="lex-inbox" title="LEGAL INBOX">
          <Inbox supabase={supabase} flash={flash} onDone={load} />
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

        <Panel
          id="lex-glossary"
          style={WIDE}
          title={`GLOSSARY · ${d.glossary_count}`}
          right={
            <Btn small variant="ghost" onClick={loadGlossary}>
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

        <Panel id="lex-sources" style={WIDE} title={`WATCHED SOURCES · ${d.sources.filter(x => x.active).length} ON`}>
          <SourcesEditor supabase={supabase} flash={flash} sources={d.sources} onChanged={load} />
        </Panel>

        <Panel
          id="lex-queries"
          style={WIDE}
          title={`SEARCH QUERIES · ${d.queries.filter(q => !q.retired).length} ACTIVE`}
        >
          <QueriesEditor supabase={supabase} flash={flash} queries={d.queries} onChanged={load} />
        </Panel>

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
                {r.summary && (
                  <div style={{ flexBasis: '100%', whiteSpace: 'pre-wrap', color: C.faint }}>{r.summary}</div>
                )}
              </Row>
            ))
          )}
        </Panel>
      </div>
      {openId && <Instrument supabase={supabase} id={openId} onClose={() => setOpenId(null)} />}
    </div>
  )
}
