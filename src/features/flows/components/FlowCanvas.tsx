'use client'
import type { FlowB } from './useFlowBuilder'
import { deleteAnnotation } from '../data/tables'
import { C } from '@/shared/ui/kit'
import { RunPicker } from './FlowDebug'
import { FlowPalette } from './FlowPalette'
import { FlowStickies } from './FlowStickies'
import FlowNodes from './FlowNodes'
import { ArrowLabel, ArrowLines } from './canvas/Arrows'
import { CompareBar, ReplayBar, SelectionBar } from './canvas/Bars'
import { ClosedFolder, OpenFolder } from './canvas/Folders'
import { MiniMap, ViewTools } from './canvas/ViewTools'

/** Everything that moves and grows with the view: folders, arrows, notes and boxes */
function World({ m }: { m: FlowB }) {
  const { accent, supabase, zoom, pan, ro, groups, gnodes, stickies, drawn, marquee, run, onDown } = m
  const { noteEdit, setNoteEdit, noteText, setNoteText, saveNote } = m
  return (
    <div
      style={{
        position: 'absolute',
        // eslint-disable-next-line local/start-and-end -- the drawing has its own places, the same in every language
        left: 0,
        top: 0,
        transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        transformOrigin: '0 0',
      }}
    >
      {/* open folders sit behind everything */}
      {groups
        .filter(g => !g.collapsed)
        .map(g => (
          <OpenFolder key={g.id} g={g} m={m} />
        ))}
      <ArrowLines m={m} />
      {drawn
        .filter(x => !x.redirected)
        .map(x => (
          <ArrowLabel key={x.e.id} arrow={x} m={m} />
        ))}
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
        <ClosedFolder key={g.id} g={g} onDown={onDown} />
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
  )
}

export default function FlowCanvas({ m }: { m: FlowB }) {
  const { templateId, setAdding, zoom, pan, boxRef, fs, sel, lock, ro, diff, setDiff, picker, setPicker, replay } = m
  const { ai, onDown, onMove, onUp, onCancel, onWheel, dropNew, centreSlot, addNote, loadReplay, mm } = m
  return (
    <div className="byk-flow" style={{ display: 'flex', gap: 10, alignItems: 'stretch' }}>
      {!ro && <FlowPalette ai={ai} onAdd={k => setAdding({ kind: k, slot: centreSlot() })} onNote={() => addNote()} />}
      <div
        ref={boxRef}
        className="byk-canvas"
        onPointerDown={e => onDown(e, 'pan')}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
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
        <World m={m} />

        {/* on top of the canvas: what is chosen, replayed or compared */}
        <div
          style={{
            position: 'absolute',
            insetInlineStart: 10,
            insetInlineEnd: 10,
            top: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            alignItems: 'flex-start',
            pointerEvents: 'none',
          }}
        >
          {sel.size > 0 && <SelectionBar m={m} />}
          {replay && <ReplayBar m={m} replay={replay} />}
          {diff && <CompareBar diff={diff} onClose={() => setDiff(null)} />}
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
        {mm && <MiniMap m={m} mm={mm} />}
        <ViewTools m={m} />
      </div>
    </div>
  )
}
