'use client'
import { useState } from 'react'
import { Btn, C, mono } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'
import { EVENT, boxName, type RunView } from '../../lib/run'

export function HistoryLog({ view }: { view: RunView }) {
  const [showLog, setShowLog] = useState(false)
  return (
    <>
      <div style={{ padding: '8px 16px' }}>
        <Btn small variant="ghost" color={C.sec} onClick={() => setShowLog(v => !v)}>
          {showLog ? 'HIDE HISTORY LOG' : `SHOW HISTORY LOG (${view.events.length})`}
        </Btn>
      </div>
      {showLog && (
        <div style={{ padding: '0 16px 12px', maxHeight: 360, overflowY: 'auto' }}>
          {view.events.map(e => (
            <div
              key={e.id}
              style={{
                display: 'flex',
                gap: 12,
                padding: '5px 0',
                borderBottom: `1px solid ${C.border}`,
                fontSize: 13,
              }}
            >
              <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, whiteSpace: 'nowrap' }}>
                {momentText(e.at)}
              </span>
              <span style={{ color: C.text, flex: 1 }}>
                {EVENT[e.kind] || e.kind}
                {e.node_id ? <span style={{ color: C.sec }}> · {boxName(view, e.node_id)}</span> : null}
                {e.detail?.error && <span style={{ color: C.red }}> · {e.detail.error}</span>}
                {e.detail?.reason && <span style={{ color: C.muted }}> · {e.detail.reason}</span>}
              </span>
              <span style={{ color: C.muted, whiteSpace: 'nowrap' }}>
                {e.actor ? view.people[e.actor] || 'Someone' : 'System'}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
