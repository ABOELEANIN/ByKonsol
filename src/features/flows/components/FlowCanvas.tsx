'use client'
import type { FlowB } from './useFlowBuilder'
import { deleteAnnotation } from '../data/tables'
import { Badge, C, exo, mono } from '@/shared/ui/kit'
import { RUN_COLOR, RUN_WORD, RunPicker } from './FlowDebug'
import { H, KIND, Rule, W, branchLabel, ruleText } from './flowShared'
import { FlowPalette } from './FlowPalette'
import { FlowStickies } from './FlowStickies'
import FlowNodes from './FlowNodes'

const tbtn = (
  label: string,
  onClick: () => void,
  opts: { disabled?: boolean; title?: string; color?: string } = {},
) => (
  <button
    type="button"
    onClick={onClick}
    disabled={opts.disabled}
    title={opts.title}
    style={{
      cursor: opts.disabled ? 'default' : 'pointer',
      opacity: opts.disabled ? 0.4 : 1,
      fontFamily: mono,
      fontSize: 12,
      minWidth: 28,
      height: 26,
      padding: '0 8px',
      borderRadius: 6,
      border: `1px solid ${C.border}`,
      background: C.surface,
      color: opts.color || C.sec,
    }}
  >
    {label}
  </button>
)

export default function FlowCanvas({ m }: { m: FlowB }) {
  const {
    templateId,
    accent,
    supabase,
    busy,
    setAdding,
    setEdgeEdit,
    zoom,
    pan,
    box,
    boxRef,
    fs,
    linkTo,
    sel,
    setSel,
    marquee,
    undoCount,
    redoCount,
    lock,
    ro,
    diff,
    setDiff,
    noteEdit,
    setNoteEdit,
    noteText,
    setNoteText,
    picker,
    setPicker,
    replay,
    exitReplay,
    rmap,
    setInspect,
    ai,
    nodeById,
    undo,
    redo,
    run,
    groups,
    stickies,
    gbox,
    gnodes,
    onDown,
    onMove,
    onUp,
    zoomAt,
    onWheel,
    fit,
    dropNew,
    centreSlot,
    outPt,
    inPt,
    path,
    copySel,
    duplicate,
    deleteSel,
    selectBranch,
    groupSel,
    toggleGroup,
    renameGroup,
    ungroup,
    addNote,
    saveNote,
    loadReplay,
    allFields,
    linking,
    drawn,
    mmItems,
    mm,
    mmJump,
  } = m
  return (
    <>
      <div style={{ display: 'flex', gap: 10, alignItems: 'stretch' }}>
        {!ro && (
          <FlowPalette ai={ai} onAdd={k => setAdding({ kind: k, slot: centreSlot() })} onNote={() => addNote()} />
        )}

        <div
          ref={boxRef}
          onPointerDown={e => onDown(e, 'pan')}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onWheel={onWheel}
          onDragOver={e => e.preventDefault()}
          onDrop={dropNew}
          style={{
            position: 'relative',
            flex: 1,
            height: fs ? 'calc(100vh - 130px)' : '72vh',
            minHeight: 480,
            overflow: 'hidden',
            borderRadius: 12,
            border: `1px solid ${C.border}`,
            backgroundColor: C.bg,
            backgroundImage: `radial-gradient(${C.border} 1px, transparent 1px)`,
            backgroundSize: `${18 * zoom}px ${18 * zoom}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
            touchAction: 'none',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {/* open folders sit behind everything */}
            {groups
              .filter(g => !g.collapsed)
              .map(g => {
                const b = gbox(g)
                if (!b) return null
                return (
                  <div
                    key={g.id}
                    style={{
                      position: 'absolute',
                      left: b.x0,
                      top: b.y0,
                      width: b.x1 - b.x0,
                      height: b.y1 - b.y0,
                      borderRadius: 16,
                      border: `1.5px dashed ${C.blue}66`,
                      background: `${C.blue}08`,
                      pointerEvents: 'none',
                    }}
                  >
                    <div
                      onPointerDown={e => onDown(e, 'group', g.id)}
                      style={{
                        pointerEvents: 'auto',
                        position: 'absolute',
                        left: 12,
                        top: -13,
                        display: 'flex',
                        gap: 6,
                        alignItems: 'center',
                        cursor: ro ? 'default' : 'move',
                        background: C.surface,
                        border: `1px solid ${C.blue}66`,
                        borderRadius: 999,
                        padding: '3px 10px',
                      }}
                    >
                      <span aria-hidden>📁</span>
                      <span style={{ fontFamily: exo, fontSize: 13, fontWeight: 600, color: C.text }}>{g.text}</span>
                      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{b.count} BOXES</span>
                      <button
                        type="button"
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => toggleGroup(g)}
                        title="Close the folder into one box"
                        style={{
                          cursor: 'pointer',
                          border: 'none',
                          background: 'none',
                          color: C.blue,
                          fontFamily: mono,
                          fontSize: 12,
                        }}
                      >
                        CLOSE
                      </button>
                      {!ro && (
                        <button
                          type="button"
                          onPointerDown={e => e.stopPropagation()}
                          onClick={() => renameGroup(g)}
                          style={{
                            cursor: 'pointer',
                            border: 'none',
                            background: 'none',
                            color: C.muted,
                            fontFamily: mono,
                            fontSize: 12,
                          }}
                        >
                          RENAME
                        </button>
                      )}
                      {!ro && (
                        <button
                          type="button"
                          onPointerDown={e => e.stopPropagation()}
                          onClick={() => ungroup(g)}
                          title="Remove the folder; the boxes stay"
                          style={{
                            cursor: 'pointer',
                            border: 'none',
                            background: 'none',
                            color: C.red,
                            fontFamily: mono,
                            fontSize: 12,
                          }}
                        >
                          UNGROUP
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}

            <svg
              style={{
                position: 'absolute',
                left: -5000,
                top: -5000,
                width: 10000,
                height: 10000,
                overflow: 'visible',
                pointerEvents: 'none',
              }}
              viewBox="-5000 -5000 10000 10000"
            >
              <defs>
                <marker
                  id="flowarr"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M0,0 L10,5 L0,10 z" fill={accent} />
                </marker>
              </defs>
              {drawn.map(({ e, a, b, redirected }) => {
                const ruled = (e.config?.rules || []).length > 0,
                  isElse = !!e.config?.is_else
                const fired = replay ? rmap.fired[e.id] : undefined
                const col = replay
                  ? fired
                    ? C.green
                    : C.muted
                  : redirected
                    ? C.muted
                    : e.branch === 'YES'
                      ? C.green
                      : e.branch === 'NO'
                        ? C.red
                        : e.config?.fallback
                          ? C.amber
                          : e.config?.category
                            ? KIND.AI_ROUTER.color
                            : ruled
                              ? C.orange
                              : isElse
                                ? C.muted
                                : accent
                return (
                  <path
                    key={e.id}
                    d={path(outPt(a, a.id === e.from_node ? e.branch : null), inPt(b))}
                    fill="none"
                    stroke={col}
                    strokeWidth={replay && fired ? 3 : 1.6}
                    strokeDasharray={
                      (replay ? fired === false : isElse || redirected || e.config?.fallback) ? '5 4' : undefined
                    }
                    markerEnd="url(#flowarr)"
                    opacity={replay ? (fired ? 1 : fired === false ? 0.45 : 0.2) : 0.9}
                  />
                )
              })}
              {linkTo &&
                linking?.id &&
                (() => {
                  const a = nodeById(linking.id!)
                  return a ? (
                    <path
                      d={path(outPt(a, linking.branch || null), linkTo)}
                      fill="none"
                      stroke={accent}
                      strokeWidth={1.6}
                      strokeDasharray="4 4"
                    />
                  ) : null
                })()}
            </svg>

            {drawn
              .filter(x => !x.redirected)
              .map(({ e, a, b }) => {
                const p1 = outPt(a, e.branch),
                  p2 = inPt(b)
                const mx = (p1.x + p2.x) / 2 + (p2.y < p1.y ? (p2.x >= p1.x ? 1 : -1) * (W / 2 + 60) : 0),
                  my = (p1.y + p2.y) / 2
                const rules: Rule[] = e.config?.rules || []
                const txt = e.branch
                  ? branchLabel(a, e.branch)
                  : e.config?.fallback
                    ? 'FALLBACK'
                    : e.config?.category
                      ? e.config.category
                      : rules.length
                        ? ruleText(rules, e.config?.match || 'ALL', allFields)
                        : e.config?.is_else
                          ? 'ELSE'
                          : a.kind === 'AI_ROUTER'
                            ? 'CHOOSE CATEGORY'
                            : ''
                const col =
                  e.branch === 'YES'
                    ? C.green
                    : e.branch === 'NO'
                      ? C.red
                      : e.config?.fallback
                        ? C.amber
                        : e.config?.category
                          ? KIND.AI_ROUTER.color
                          : rules.length
                            ? C.orange
                            : C.muted
                return (
                  <div
                    key={e.id}
                    style={{
                      position: 'absolute',
                      left: mx,
                      top: my,
                      transform: 'translate(-50%,-50%)',
                      display: 'flex',
                      gap: 4,
                      alignItems: 'center',
                    }}
                  >
                    <button
                      type="button"
                      onPointerDown={ev => ev.stopPropagation()}
                      onClick={() => setEdgeEdit(e)}
                      title="Arrow settings and rules"
                      style={{
                        cursor: 'pointer',
                        maxWidth: 180,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        fontFamily: mono,
                        fontSize: 12,
                        letterSpacing: '0.01em',
                        color: col,
                        border: `1px solid ${col}66`,
                        background: C.surface,
                        borderRadius: 999,
                        padding: txt ? '2px 8px' : '2px 6px',
                      }}
                    >
                      {txt || '⋯'}
                    </button>
                    {!ro && (
                      <button
                        type="button"
                        onPointerDown={ev => ev.stopPropagation()}
                        title="Insert a box here"
                        onClick={() =>
                          setAdding({
                            kind: 'TASK',
                            slot: {
                              after: a.id,
                              branch: e.branch,
                              before: b.id,
                              x: Math.round(mx),
                              y: Math.round(my - H / 2),
                            },
                          })
                        }
                        style={{
                          cursor: 'pointer',
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          border: `1px dashed ${accent}`,
                          background: C.bg,
                          color: accent,
                          fontSize: 13,
                          lineHeight: '14px',
                          padding: 0,
                        }}
                      >
                        +
                      </button>
                    )}
                  </div>
                )
              })}

            <FlowStickies
              stickies={stickies}
              ro={ro}
              noteEdit={noteEdit}
              setNoteEdit={setNoteEdit}
              noteText={noteText}
              setNoteText={setNoteText}
              saveNote={saveNote}
              onNoteDown={(e, id) => onDown(e, 'note', id)}
              onRemove={id => run(() => deleteAnnotation(supabase, id), 'Note removed')}
            />

            {Object.values(gnodes).map(g => (
              <div
                key={g.id}
                data-node={g.id}
                onPointerDown={e => onDown(e, 'node', g.id)}
                title="Click to open the folder; drag to move it"
                style={{
                  position: 'absolute',
                  left: g.pos_x - W / 2,
                  top: g.pos_y,
                  width: W,
                  height: H,
                  boxSizing: 'border-box',
                  cursor: 'pointer',
                  userSelect: 'none',
                  background: C.surface,
                  border: `1.5px solid ${C.blue}88`,
                  borderRadius: 12,
                  padding: '10px 12px',
                  display: 'flex',
                  gap: 10,
                  boxShadow: `4px 4px 0 -1px ${C.surface}, 4px 4px 0 0 ${C.blue}55, 8px 8px 0 -1px ${C.surface}, 8px 8px 0 0 ${C.blue}33, 0 8px 20px rgba(0,0,0,0.22)`,
                }}
              >
                <span
                  aria-hidden
                  style={{
                    flex: '0 0 30px',
                    height: 30,
                    borderRadius: 8,
                    display: 'grid',
                    placeItems: 'center',
                    background: `${C.blue}22`,
                    color: C.blue,
                    fontSize: 14,
                  }}
                >
                  📁
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <Badge color={C.blue}>FOLDER · {g.count} BOXES</Badge>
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
                    {g.label}
                  </span>
                  <span style={{ display: 'block', fontSize: 12, color: C.faint, marginTop: 3 }}>Click to open</span>
                </span>
              </div>
            ))}

            <FlowNodes m={m} />
            {marquee && (
              <div
                style={{
                  position: 'absolute',
                  left: Math.min(marquee.a.x, marquee.b.x),
                  top: Math.min(marquee.a.y, marquee.b.y),
                  width: Math.abs(marquee.b.x - marquee.a.x),
                  height: Math.abs(marquee.b.y - marquee.a.y),
                  border: `1px dashed ${accent}`,
                  background: `${accent}12`,
                  pointerEvents: 'none',
                }}
              />
            )}
          </div>

          {/* top overlays: selection bar, compare banner */}
          <div
            style={{
              position: 'absolute',
              left: 10,
              right: 10,
              top: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              alignItems: 'flex-start',
              pointerEvents: 'none',
            }}
          >
            {sel.size > 0 && (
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
                <span style={{ fontFamily: mono, fontSize: 12, color: C.text, marginRight: 4 }}>
                  {sel.size} SELECTED
                </span>
                {tbtn('COPY', () => copySel())}
                {tbtn('DUPLICATE', duplicate, { disabled: ro })}
                {tbtn('SELECT WHAT FOLLOWS', selectBranch, {
                  title: 'Add every box after these to the selection (a whole branch)',
                })}
                {tbtn('PUT IN FOLDER', groupSel, { disabled: ro || sel.size < 2 })}
                {tbtn('DELETE', deleteSel, { disabled: ro, color: C.red })}
                {tbtn('CLEAR', () => setSel(new Set()))}
              </div>
            )}
            {replay && (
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
                  border: `1px solid ${RUN_COLOR[replay.flow_status === 'COMPLETED' ? 'DONE' : replay.flow_status === 'RUNNING' ? 'ACTIVE' : 'FAILED'] || C.border}`,
                  fontSize: 13,
                  color: C.sec,
                }}
              >
                <b style={{ color: C.text }}>
                  {replay.is_test ? 'Test run' : 'Run'} {replay.reference}
                </b>
                <Badge
                  color={
                    replay.flow_status === 'COMPLETED'
                      ? C.green
                      : replay.flow_status === 'RUNNING'
                        ? C.blue
                        : replay.flow_status === 'FAILED'
                          ? C.red
                          : C.muted
                  }
                >
                  {replay.flow_status}
                </Badge>
                <span>
                  {replay.done} of {replay.total} boxes reached are finished
                  {replay.flow_status === 'RUNNING' ? ' · updating live' : ''}
                </span>
                {replay.is_test &&
                  Object.entries(rmap.flow).some(
                    ([id, r]) =>
                      r.status === 'ACTIVE' && ['TASK', 'DECISION', 'APPROVAL'].includes(nodeById(id)?.kind || ''),
                  ) && <span style={{ color: C.blue }}>· click the blue box to answer it</span>}
                <span style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: mono, fontSize: 12 }}>
                  {(['DONE', 'ACTIVE', 'WAITING', 'FAILED', 'SKIPPED'] as const).map(s => (
                    <span key={s} style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: RUN_COLOR[s] }} />
                      {RUN_WORD[s]}
                    </span>
                  ))}
                </span>
                {tbtn('CHANGE RUN', () => setPicker(true))}
                {tbtn('EXIT REPLAY', () => {
                  exitReplay()
                  setInspect(null)
                })}
              </div>
            )}
            {diff && (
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
                <span style={{ color: C.green }}>
                  {Object.values(diff.marks).filter(m => m === 'ADDED').length} new
                </span>
                ·
                <span style={{ color: C.amber }}>
                  {Object.values(diff.marks).filter(m => m === 'CHANGED').length} changed
                </span>
                ·
                <span style={{ color: C.red }} title={diff.removed.join(', ')}>
                  {diff.removed.length} removed
                  {diff.removed.length
                    ? ` (${diff.removed.slice(0, 3).join(', ')}${diff.removed.length > 3 ? '…' : ''})`
                    : ''}
                </span>
                ·
                <span>
                  arrows +{diff.arrowsAdded} −{diff.arrowsRemoved}
                </span>
                {tbtn('CLOSE', () => setDiff(null))}
              </div>
            )}
          </div>

          <style>{`@keyframes bykPulse { 0%,100% { box-shadow: 0 0 0 2px ${C.blue}33, 0 8px 20px rgba(0,0,0,.22) } 50% { box-shadow: 0 0 0 8px ${C.blue}22, 0 8px 20px rgba(0,0,0,.22) } } @media (prefers-reduced-motion: reduce) { [data-node] { animation: none !important } }`}</style>
          {picker && (
            <RunPicker
              templateId={templateId}
              current={replay?.id}
              canClear={!!lock?.can_edit}
              onClose={() => setPicker(false)}
              onPick={r => {
                setPicker(false)
                loadReplay(r)
              }}
            />
          )}
          {/* mini-map */}
          {mm && (
            <div
              onPointerDown={e => e.stopPropagation()}
              style={{
                position: 'absolute',
                left: 10,
                bottom: 10,
                padding: 4,
                borderRadius: 8,
                background: C.surface,
                border: `1px solid ${C.border}`,
                opacity: 0.95,
              }}
            >
              <svg
                width={mm.w}
                height={mm.h}
                style={{ display: 'block', cursor: 'pointer' }}
                aria-label="Map of the whole workflow; click to jump"
                onPointerDown={e => {
                  mmJump(e)
                  e.currentTarget.setPointerCapture(e.pointerId)
                }}
                onPointerMove={e => {
                  if (e.buttons === 1) mmJump(e)
                }}
              >
                {mmItems.map((i, k) => (
                  <rect
                    key={k}
                    x={(i.x - mm.x0) * mm.s}
                    y={(i.y - mm.y0) * mm.s}
                    width={Math.max(2, i.w * mm.s)}
                    height={Math.max(2, i.h * mm.s)}
                    rx={1.5}
                    fill={i.s ? accent : i.c}
                    opacity={i.s ? 0.95 : 0.6}
                  />
                ))}
                <rect
                  x={(-pan.x / zoom - mm.x0) * mm.s}
                  y={(-pan.y / zoom - mm.y0) * mm.s}
                  width={(box.w / zoom) * mm.s}
                  height={(box.h / zoom) * mm.s}
                  fill={`${accent}14`}
                  stroke={accent}
                  strokeWidth={1}
                  rx={2}
                />
              </svg>
            </div>
          )}

          <div
            style={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', gap: 4, alignItems: 'center' }}
            onPointerDown={e => e.stopPropagation()}
          >
            {tbtn('↶', undo, {
              disabled: ro || busy || !undoCount,
              title: `Undo (Ctrl+Z)${undoCount ? ` · ${undoCount} step${undoCount > 1 ? 's' : ''}` : ''}`,
            })}
            {tbtn('↷', redo, { disabled: ro || busy || !redoCount, title: 'Redo (Ctrl+Y)' })}
            <span style={{ width: 6 }} />
            {tbtn('−', () => zoomAt(zoom * 0.85), { title: 'Zoom out' })}
            <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, minWidth: 34, textAlign: 'center' }}>
              {Math.round(zoom * 100)}%
            </span>
            {tbtn('+', () => zoomAt(zoom * 1.15), { title: 'Zoom in' })}
            {tbtn('FIT', fit, { title: 'Show the whole workflow (0)' })}
          </div>
        </div>
      </div>
    </>
  )
}
