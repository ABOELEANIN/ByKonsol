'use client'
import { Badge, Btn, C, Empty, Panel, exo, mono } from '@/shared/ui/kit'
import type { Legal } from '../../hooks/useLegal'
import { Link, Row, Stat, TIER_COLOR, WIDE, day, daysTo, when, type Dash, type LegalRow } from './legal-shared'
import { press } from '@/shared/ui/press'

function InstrumentLink({ id, open }: { id: string; open: (id: string) => void }) {
  return (
    <a {...press(() => open(id))} style={{ cursor: 'pointer', color: C.blue, fontFamily: mono, fontSize: 12 }}>
      {id}
    </a>
  )
}

export function Deadlines({ rows, open }: { rows: LegalRow[]; open: (id: string) => void }) {
  const upcoming = rows.filter(x => daysTo(x.due_date) >= 0)
  if (upcoming.length === 0) return null
  return (
    <Panel id="lex-deadlines" title={`DEADLINES · ${upcoming.length}`}>
      {upcoming.map(x => {
        const n = daysTo(x.due_date)
        return (
          <Row key={x.id}>
            <Badge color={n <= 7 ? C.red : n <= 30 ? C.amber : C.blue}>{n === 0 ? 'TODAY' : `${n} DAYS`}</Badge>
            <span style={{ color: C.text, flex: '1 1 300px' }}>{x.what}</span>
            <span>{day(x.due_date)}</span>
            {x.inst_id && <InstrumentLink id={x.inst_id} open={open} />}
            <Link href={x.source_url}>source</Link>
          </Row>
        )
      })}
    </Panel>
  )
}

export function Since({ m, d, open }: { m: Legal; d: Dash; open: (id: string) => void }) {
  return (
    <Panel
      id="lex-since"
      title={`WHAT CHANGED SINCE ${d.seen_at ? day(d.seen_at).toUpperCase() : 'THE START'} · ${d.since.length}`}
      right={
        d.since.length > 0 ? (
          <Btn small variant="ghost" onClick={m.markSeen}>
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
            {c.inst_id && <InstrumentLink id={c.inst_id} open={open} />}
            <span>{day(c.at)}</span>
            <Link href={c.url}>source</Link>
          </Row>
        ))
      )}
    </Panel>
  )
}

export function Totals({ d }: { d: Dash }) {
  const count = (of: keyof NonNullable<Dash['totals']>) => d.totals?.[of] ?? 0
  const lastRun = d.runs[0]
  return (
    <Panel id="lex-totals" style={WIDE} title="KNOWLEDGE BASE">
      <div style={{ display: 'flex', flexWrap: 'wrap' }}>
        <Stat label="REGISTERED" value={count('registered')} note="every instrument found (depth 1)" color={C.purple} />
        <Stat label="FULL-TEXT NOTES" value={count('depth2')} note="counted separately (depth 2)" color={C.green} />
        <Stat label="TOPICS" value={count('topics')} />
        <Stat label="GLOSSARY" value={count('glossary')} note="AR · EN · FR" />
        <Stat
          label="OPEN SIGNALS"
          value={count('signals_open')}
          note={`${count('signals_resolved')} resolved`}
          color={C.amber}
        />
        <Stat label="RUNS" value={count('runs')} note={lastRun ? `last ${when(lastRun.started_at)}` : 'not run yet'} />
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
  )
}
