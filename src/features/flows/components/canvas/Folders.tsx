import { Badge, C, exo, mono } from '@/shared/ui/kit'
import { H, W, type Ann } from '../flowShared'
import type { FlowB } from '../useFlowBuilder'
import { Sign } from '@/shared/ui/Sign'

const Act = ({ name, color, title, onClick }: { name: string; color: string; title?: string; onClick: () => void }) => (
  <button
    type="button"
    onPointerDown={e => e.stopPropagation()}
    onClick={onClick}
    title={title}
    style={{ cursor: 'pointer', border: 'none', background: 'none', color, fontFamily: mono, fontSize: 12 }}
  >
    {name}
  </button>
)

/** The frame around the boxes of an open folder */
export function OpenFolder({ g, m }: { g: Ann; m: FlowB }) {
  const { gbox, ro, onDown, toggleGroup, renameGroup, ungroup } = m
  const b = gbox(g)
  if (!b) return null
  return (
    <div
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
          insetInlineStart: 12,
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
        <Sign name="folder" />
        <span style={{ fontFamily: exo, fontSize: 13, fontWeight: 600, color: C.text }}>{g.text}</span>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{b.count} BOXES</span>
        <Act name="CLOSE" color={C.blue} title="Close the folder into one box" onClick={() => toggleGroup(g)} />
        {!ro && <Act name="RENAME" color={C.muted} onClick={() => renameGroup(g)} />}
        {!ro && (
          <Act name="UNGROUP" color={C.red} title="Remove the folder; the boxes stay" onClick={() => ungroup(g)} />
        )}
      </div>
    </div>
  )
}

/** A closed folder is one box */
export function ClosedFolder({ g, onDown }: { g: FlowB['gnodes'][string]; onDown: FlowB['onDown'] }) {
  return (
    <div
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
        <Sign name="folder" size={20} />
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
  )
}
