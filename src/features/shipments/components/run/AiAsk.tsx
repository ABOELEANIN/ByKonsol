'use client'
import { Btn, C } from '@/shared/ui/kit'
import type { Act } from '../../hooks/useRun'
import type { RunBox } from '../../lib/run'

/** What the AI wants to do, and the person's answer. */
export function AiAsk({ f, label, busy, act }: { f: RunBox; label?: string | null; busy: boolean; act: Act }) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 10,
        alignItems: 'center',
        margin: '0 0 10px',
        padding: '10px 12px',
        borderRadius: 8,
        border: `1px solid ${C.amber}66`,
        background: `${C.amber}10`,
      }}
    >
      <span aria-hidden>✦</span>
      <span style={{ flex: 1, minWidth: 200, fontSize: 13, color: C.text }}>
        <b>{label || 'AI worker'}</b>: {f.data?.pending?.summary || 'asks permission to act'}
        {!!f.data?.pending?.input && (
          <code style={{ display: 'block', marginTop: 4, fontSize: 12, color: C.muted, whiteSpace: 'pre-wrap' }}>
            {JSON.stringify(f.data?.pending?.input).slice(0, 400)}
          </code>
        )}
      </span>
      <Btn
        small
        color={C.green}
        disabled={busy}
        onClick={() => act('fn_flow_ai_decide', { p_node: f.node_id, p_approve: true }, 'Allowed · the AI carries on')}
      >
        ALLOW
      </Btn>
      <Btn
        small
        variant="ghost"
        color={C.red}
        disabled={busy}
        onClick={() => act('fn_flow_ai_decide', { p_node: f.node_id, p_approve: false }, 'Refused · the AI was told')}
      >
        REFUSE
      </Btn>
    </div>
  )
}
