import { Badge, C, Panel, exo, mono } from '@/shared/ui/kit'
import type { Dash } from '../../../lib/aiManager'
import { Stat, WIDE, when } from './parts'

type Health = Dash['health']

function EmailReading({ h, onPersonal }: { h: Health; onPersonal: (on: boolean) => void }) {
  const emailTotal = Object.values(h.email || {}).reduce((a, b) => a + b, 0)
  return (
    <div
      style={{
        padding: '10px 16px',
        borderTop: `1px solid ${C.border}`,
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        flexWrap: 'wrap',
      }}
    >
      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>EMAIL READING</span>
      {emailTotal === 0 ? (
        <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No shipment-linked emails yet</span>
      ) : (
        Object.entries(h.email).map(([k, v]) => (
          <Badge key={k} color={k === 'done' ? C.green : k === 'error' ? C.red : C.amber}>
            {k.toUpperCase()} {v}
          </Badge>
        ))
      )}
      <label
        style={{
          marginInlineStart: 'auto',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontFamily: exo,
          fontSize: 13,
          color: C.sec,
        }}
      >
        <input type="checkbox" checked={h.learn_personal_email} onChange={e => onPersonal(e.target.checked)} />
        Learn from personal emails that users link to shipments
      </label>
      {!h.ai_key_saved && (
        <span style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
          Waiting: no AI key saved — emails queue until one is added in AI SETTINGS.
        </span>
      )}
    </div>
  )
}

/** What was recorded and learned, what waits, and what failed */
export function HealthPanel({ h, onPersonal }: { h: Health; onPersonal: (on: boolean) => void }) {
  return (
    <Panel title="LEARNING HEALTH" style={WIDE}>
      <div style={{ display: 'flex', flexWrap: 'wrap' }}>
        <Stat label="EVENTS TODAY" value={h.captured_today} />
        <Stat label="THIS WEEK" value={h.captured_week} />
        <Stat label="RAW EVENTS KEPT" value={h.captured_total} note="raw events are kept 90 days" />
        <Stat label="FACTS LEARNED" value={h.facts_total} color={C.blue} />
        <Stat label="FAILED" value={h.failed} color={h.failed ? C.red : C.text} />
        <Stat
          label="QUEUE DEPTH"
          value={h.queue_depth}
          color={h.queue_depth > 500 ? C.amber : C.text}
          note={h.oldest_waiting ? `oldest ${when(h.oldest_waiting)}` : 'empty — all caught up'}
        />
      </div>
      <EmailReading h={h} onPersonal={onPersonal} />
      {h.recent_errors.length > 0 && (
        <div style={{ borderTop: `1px solid ${C.border}`, padding: '10px 16px' }}>
          {h.recent_errors.map((e, i) => (
            <div key={i} style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
              {e.event} · {e.error} <span style={{ color: C.faint }}>({when(e.at)})</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}
