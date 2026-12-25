import { Badge, C, mono } from '@/shared/ui/kit'
import { RUN_COLOR, RUN_WORD } from '../FlowDebug'
import { STEP_KINDS, type Diff } from '../flowShared'
import type { FlowB } from '../useFlowBuilder'
import { ToolButton } from './ToolButton'

/** What can be done with the chosen boxes */
export function SelectionBar({ m }: { m: FlowB }) {
  const { accent, sel, setSel, ro, copySel, duplicate, selectBranch, groupSel, deleteSel } = m
  return (
    <div
      onPointerDown={e => e.stopPropagation()}
      style={{
        pointerEvents: 'auto',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 4,
        alignItems: 'center',
        padding: '5px 8px',
        borderRadius: 8,
        background: C.surface,
        border: `1px solid ${accent}66`,
        boxShadow: '0 6px 16px rgba(0,0,0,0.25)',
      }}
    >
      <span style={{ fontFamily: mono, fontSize: 12, color: C.text, marginInlineEnd: 4 }}>{sel.size} SELECTED</span>
      <ToolButton label="COPY" onClick={copySel} />
      <ToolButton label="DUPLICATE" onClick={duplicate} disabled={ro} />
      <ToolButton
        label="SELECT WHAT FOLLOWS"
        onClick={selectBranch}
        title="Add every box after these to the selection (a whole branch)"
      />
      <ToolButton label="PUT IN FOLDER" onClick={groupSel} disabled={ro || sel.size < 2} />
      <ToolButton label="DELETE" onClick={deleteSel} disabled={ro} color={C.red} />
      <ToolButton label="CLEAR" onClick={() => setSel(new Set())} />
    </div>
  )
}

const STATUS_COLOR: Record<string, string> = { COMPLETED: C.green, RUNNING: C.blue, FAILED: C.red }

/** The run that is replayed on the canvas */
export function ReplayBar({ m, replay }: { m: FlowB; replay: NonNullable<FlowB['replay']> }) {
  const { rmap, nodeById, setPicker, exitReplay, setInspect } = m
  const working = Object.entries(rmap.flow).filter(([, r]) => r.status === 'ACTIVE')
  const toAnswer = working.map(([id]) => nodeById(id)).some(n => n && STEP_KINDS.includes(n.kind))
  const frame = { COMPLETED: RUN_COLOR.DONE, RUNNING: RUN_COLOR.ACTIVE }[replay.flow_status || ''] || RUN_COLOR.FAILED
  const leave = () => {
    exitReplay()
    setInspect(null)
  }
  return (
    <div
      onPointerDown={e => e.stopPropagation()}
      style={{
        pointerEvents: 'auto',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        alignItems: 'center',
        padding: '6px 10px',
        borderRadius: 8,
        background: C.surface,
        border: `1px solid ${frame}`,
        fontSize: 13,
        color: C.sec,
      }}
    >
      <b style={{ color: C.text }}>
        {replay.is_test ? 'Test run' : 'Run'} {replay.reference}
      </b>
      <Badge color={STATUS_COLOR[replay.flow_status] || C.muted}>{replay.flow_status}</Badge>
      <span>
        {replay.done} of {replay.total} boxes reached are finished
        {replay.flow_status === 'RUNNING' ? ' · updating live' : ''}
      </span>
      {replay.is_test && toAnswer && <span style={{ color: C.blue }}>· click the blue box to answer it</span>}
      <span style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: mono, fontSize: 12 }}>
        {(['DONE', 'ACTIVE', 'WAITING', 'FAILED', 'SKIPPED'] as const).map(s => (
          <span key={s} style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: RUN_COLOR[s] }} />
            {RUN_WORD[s]}
          </span>
        ))}
      </span>
      <ToolButton label="CHANGE RUN" onClick={() => setPicker(true)} />
      <ToolButton label="EXIT REPLAY" onClick={leave} />
    </div>
  )
}

/** What is new, changed or gone since the version it is compared with */
export function CompareBar({ diff, onClose }: { diff: Diff; onClose: () => void }) {
  const count = (mark: 'ADDED' | 'CHANGED') => Object.values(diff.marks).filter(x => x === mark).length
  return (
    <div
      onPointerDown={e => e.stopPropagation()}
      style={{
        pointerEvents: 'auto',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        alignItems: 'center',
        padding: '6px 10px',
        borderRadius: 8,
        background: C.surface,
        border: `1px solid ${C.blue}66`,
        fontSize: 13,
        color: C.sec,
        maxWidth: '100%',
      }}
    >
      <b style={{ color: C.text }}>Compared with {diff.label}:</b>
      <span style={{ color: C.green }}>{count('ADDED')} new</span>·
      <span style={{ color: C.amber }}>{count('CHANGED')} changed</span>·
      <span style={{ color: C.red }} title={diff.removed.join(', ')}>
        {diff.removed.length} removed
        {diff.removed.length ? ` (${diff.removed.slice(0, 3).join(', ')}${diff.removed.length > 3 ? '…' : ''})` : ''}
      </span>
      ·
      <span>
        arrows +{diff.arrowsAdded} −{diff.arrowsRemoved}
      </span>
      <ToolButton label="CLOSE" onClick={onClose} />
    </div>
  )
}
