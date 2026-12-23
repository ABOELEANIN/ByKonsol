'use client'
import type { FlowB } from './useFlowBuilder'
import { Badge, C, exo, mono } from '@/shared/ui/kit'
import { RUN_COLOR, RUN_WORD, dur } from './FlowDebug'
import { speedKey } from '../lib/flowGraph'
import { BRANCHING, H, KIND, W, branchLabel, ruleText } from './flowShared'

export default function FlowNodes({ m }: { m: FlowB }) {
  const {
    accent,
    phases,
    fields,
    depts,
    fns,
    assigned,
    speed,
    hover,
    sel,
    ro,
    diff,
    replay,
    rmap,
    tplList,
    stepOf,
    issueFor,
    title,
    visible,
    onDown,
    slowest,
  } = m
  return (
    <>
      {visible.map(n => {
        const k = KIND[n.kind],
          st = stepOf(n),
          errs = issueFor(n.id)
        const bad = errs.some(i => i.severity === 'ERROR'),
          warn = !bad && errs.length > 0
        const sp = speed?.[speedKey(n)]
        const picked = sel.has(n.id),
          mark = diff?.marks[n.id]
        const rr = replay ? rmap.flow[n.id] : undefined
        const rcol = rr ? RUN_COLOR[rr.status] : undefined
        const border = rcol
          ? rcol
          : replay
            ? C.border
            : picked
              ? accent
              : mark === 'ADDED'
                ? C.green
                : mark === 'CHANGED'
                  ? C.amber
                  : bad
                    ? C.red
                    : warn
                      ? C.amber
                      : hover === n.id
                        ? accent
                        : slowest === n.id
                          ? C.red
                          : `${k.color}66`
        const sub =
          n.kind === 'TASK' || n.kind === 'DECISION'
            ? [
                st ? phases.find(p => p.id === st.phase_id)?.name : '',
                st?.sla_hours ? `SLA ${st.sla_hours}h` : '',
                st && !assigned.has(st.id) ? 'NOT ASSIGNED' : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : n.kind === 'APPROVAL'
              ? n.config?.approver === 'ASSIGNMENTS'
                ? 'Approver: assigned departments'
                : "Approver: starter's manager"
              : n.kind === 'WAIT'
                ? `Wait ${n.config?.amount || '?'} ${n.config?.unit || 'days'}`
                : n.kind === 'CONDITION'
                  ? n.config?.rules?.length
                    ? ruleText(n.config.rules, n.config.match, fields)
                    : 'No rule yet'
                  : n.kind === 'EMAIL'
                    ? `To: ${[...(Array.isArray(n.config?.to) ? n.config.to : []), ...(n.config?.department_ids || []).map((d: string) => depts.find(x => x.id === d)?.name)].filter(Boolean).join(', ') || 'nobody yet'}`
                    : n.kind === 'WEBHOOK'
                      ? n.config?.url
                        ? `${n.config?.method || 'POST'} ${n.config.url}`
                        : 'No web address yet'
                      : n.kind === 'NOTIFY'
                        ? `To: ${[...(n.config?.department_ids || []).map((d: string) => depts.find(x => x.id === d)?.name), ...(n.config?.function_ids || []).map((f: string) => fns.find(x => x.id === f)?.name)].filter(Boolean).join(', ') || 'everyone'}`
                        : n.kind === 'AI_AGENT'
                          ? (n.config?.goal ? `Goal: ${n.config.goal}` : 'No goal yet') +
                            ((n.config?.tools || []).length ? ` · ${(n.config.tools || []).length} tools` : '')
                          : n.kind === 'AI_ROUTER'
                            ? (n.config?.categories || []).length
                              ? (n.config.categories || []).map(c => c.name).join(' / ')
                              : 'No categories yet'
                            : n.kind === 'AI_EXTRACT'
                              ? (n.config?.fields || []).length
                                ? `Finds: ${(n.config.fields || []).map(f => f.label || f.key).join(', ')}`
                                : 'No fields yet'
                              : n.kind === 'AI_WRITE'
                                ? n.config?.instruction
                                  ? `${n.config.style || 'free'}: ${n.config.instruction}`
                                  : 'No instruction yet'
                                : n.kind === 'AI_GUARD'
                                  ? n.config?.text
                                    ? `Checks ${n.config.text}`
                                    : 'No text to check yet'
                                  : n.kind === 'SUBFLOW'
                                    ? n.config?.template_id
                                      ? `Runs “${tplList.find(t => t.id === n.config.template_id)?.name || 'another workflow'}”`
                                      : 'No workflow chosen yet'
                                    : n.kind === 'START'
                                      ? 'Trigger'
                                      : ''
        const warnSub = /NOT ASSIGNED|nobody|No rule|No web|yet$/.test(sub)
        return (
          <div
            key={n.id}
            data-node={n.id}
            onPointerDown={e => onDown(e, 'node', n.id)}
            style={{
              position: 'absolute',
              left: n.pos_x - W / 2,
              top: n.pos_y,
              width: W,
              height: H,
              boxSizing: 'border-box',
              cursor: 'pointer',
              userSelect: 'none',
              background: picked ? `color-mix(in srgb, ${accent} 10%, var(--byk-surface))` : C.surface,
              border: `${picked || mark ? 2 : 1.5}px solid ${border}`,
              borderRadius: n.kind === 'START' || n.kind === 'END' ? 30 : 12,
              padding: '10px 12px',
              boxShadow: rcol
                ? `0 0 0 3px ${rcol}22, 0 8px 20px rgba(0,0,0,0.22)`
                : `0 0 0 1px ${k.color}10, 0 8px 20px rgba(0,0,0,0.22)`,
              display: 'flex',
              gap: 10,
              opacity: replay ? (!rr ? 0.35 : rr.status === 'SKIPPED' ? 0.5 : 1) : 1,
              animation:
                rr && (rr.status === 'ACTIVE' || rr.status === 'RETRY')
                  ? 'bykPulse 1.4s ease-in-out infinite'
                  : undefined,
            }}
          >
            <span
              aria-hidden
              style={{
                flex: '0 0 30px',
                height: 30,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                background: `${k.color}22`,
                color: k.color,
                border: `1px solid ${k.color}55`,
                fontSize: 14,
              }}
            >
              {k.icon}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                <Badge color={k.color}>{k.label}</Badge>
                {mark && !replay && (
                  <Badge color={mark === 'ADDED' ? C.green : C.amber}>{mark === 'ADDED' ? 'NEW' : 'CHANGED'}</Badge>
                )}
                {rr && (
                  <Badge color={rcol}>
                    {RUN_WORD[rr.status] || rr.status}
                    {rr.outcome && rr.status === 'DONE' ? ` · ${branchLabel(n, rr.outcome as 'YES' | 'NO')}` : ''}{' '}
                    {dur(rr.entered_at, rr.done_at)}
                  </Badge>
                )}
                {n.config?.pin && (
                  <span title="Pinned output: test runs reuse it" aria-label="Pinned">
                    📌
                  </span>
                )}
                {sp?.avg != null && (
                  <Badge color={slowest === n.id ? C.red : C.sec}>
                    AVG {Number(sp.avg) < 1 ? `${Math.round(Number(sp.avg) * 60)}M` : `${sp.avg}H`}
                  </Badge>
                )}
                {!!sp?.running && <Badge color={C.blue}>{sp.running} NOW</Badge>}
              </span>
              <span
                style={{
                  display: 'block',
                  fontFamily: exo,
                  fontWeight: 600,
                  fontSize: 14,
                  color: C.text,
                  marginTop: 4,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {title(n)}
              </span>
              <span
                style={{
                  display: 'block',
                  fontSize: 12,
                  color: warnSub ? C.amber : C.faint,
                  marginTop: 3,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {sub}
              </span>
            </span>
            {errs.length > 0 && (
              <span
                role="img"
                aria-label={errs.map(i => i.message).join('. ')}
                title={errs.map(i => `• ${i.message}`).join('\n')}
                style={{
                  position: 'absolute',
                  right: -8,
                  top: -8,
                  minWidth: 18,
                  height: 18,
                  padding: '0 4px',
                  boxSizing: 'border-box',
                  borderRadius: 9,
                  display: 'grid',
                  placeItems: 'center',
                  background: bad ? C.red : C.amber,
                  color: '#111',
                  fontFamily: mono,
                  fontSize: 12,
                  fontWeight: 700,
                  border: `2px solid ${C.bg}`,
                }}
              >
                {bad ? '!' : '?'}
                {errs.length > 1 ? errs.length : ''}
              </span>
            )}
            {n.kind !== 'START' && (
              <span
                aria-hidden
                style={{
                  position: 'absolute',
                  left: W / 2 - 5,
                  top: -6,
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: C.bg,
                  border: `1.5px solid ${accent}`,
                }}
              />
            )}
            {n.kind !== 'END' &&
              !ro &&
              (BRANCHING.includes(n.kind) ? (['YES', 'NO'] as const) : [null]).map(b => (
                <span
                  key={b || 'out'}
                  title={b ? `Drag to draw the ${branchLabel(n, b)} arrow` : 'Drag to draw an arrow'}
                  onPointerDown={e => onDown(e, 'link', n.id, b)}
                  style={{
                    position: 'absolute',
                    left: W / 2 + (b === 'YES' ? -60 : b === 'NO' ? 60 : 0) - 7,
                    top: H - 7,
                    width: 14,
                    height: 14,
                    borderRadius: '50%',
                    cursor: 'crosshair',
                    background: b === 'YES' ? C.green : b === 'NO' ? C.red : accent,
                    border: `2px solid ${C.surface}`,
                  }}
                />
              ))}
            {BRANCHING.includes(n.kind) && (
              <>
                <span
                  style={{
                    position: 'absolute',
                    left: W / 2 - 60 - 22,
                    top: H + 9,
                    fontFamily: mono,
                    fontSize: 11,
                    color: C.green,
                  }}
                >
                  {branchLabel(n, 'YES')}
                </span>
                <span
                  style={{
                    position: 'absolute',
                    left: W / 2 + 60 - 14,
                    top: H + 9,
                    fontFamily: mono,
                    fontSize: 11,
                    color: C.red,
                  }}
                >
                  {branchLabel(n, 'NO')}
                </span>
              </>
            )}
          </div>
        )
      })}
    </>
  )
}
