'use client'
import { Badge, Btn, C, Select, mono } from '@/shared/ui/kit'
import { TOOL_KINDS, TOOL_STATUS, type SystemTool } from '@/lib/tools'
import { copyOf, toolFacts, type ToolDraft, type ToolUsage } from '../../lib/toolSpec'

type Props = {
  t: SystemTool
  usage?: ToolUsage
  onEdit: (t: ToolDraft) => void
  onStatus: (s: SystemTool['status']) => void
  onDelete: () => void
}

function Icon({ t }: { t: SystemTool }) {
  return (
    <span
      aria-hidden
      style={{
        width: 34,
        height: 34,
        borderRadius: 8,
        display: 'grid',
        placeItems: 'center',
        background: `${t.color}1f`,
        color: t.color,
        fontSize: 16,
        flexShrink: 0,
      }}
    >
      {t.icon}
    </span>
  )
}

function About({ t, usage }: Pick<Props, 't' | 'usage'>) {
  const st = TOOL_STATUS.find(s => s.value === t.status)!
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
        <span style={{ fontFamily: mono, fontWeight: 700, fontSize: 14, color: C.text }}>{t.name}</span>
        <code style={{ fontSize: 11, color: C.faint }}>{t.code}</code>
        <Badge color={st.color}>{st.label.toUpperCase()}</Badge>
        <Badge color={C.sec}>{TOOL_KINDS.find(k => k.value === t.kind)?.label.toUpperCase()}</Badge>
        {t.modules.length > 0 && <Badge color={C.blue}>{t.modules.join(' ')}</Badge>}
      </div>
      <div style={{ fontSize: 13, color: C.sec }}>{t.description}</div>
      <div style={{ fontSize: 12, color: C.faint, marginTop: 4 }}>{toolFacts(t, usage)}</div>
    </div>
  )
}

export function ToolCard({ t, usage, onEdit, onStatus, onDelete }: Props) {
  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderInlineStart: `3px solid ${t.color}`,
        borderRadius: 10,
        padding: '14px 18px',
        display: 'flex',
        gap: 14,
        alignItems: 'center',
        opacity: t.status === 'OFF' ? 0.6 : 1,
      }}
    >
      <Icon t={t} />
      <About t={t} usage={usage} />
      <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <div style={{ width: 130 }}>
          <Select
            value={t.status}
            onChange={v => onStatus(v as SystemTool['status'])}
            options={TOOL_STATUS.map(s => ({ value: s.value, label: s.label }))}
          />
        </div>
        <Btn small variant="ghost" onClick={() => onEdit(t)}>
          EDIT
        </Btn>
        <Btn small variant="ghost" color={C.sec} onClick={() => onEdit(copyOf(t))}>
          DUPLICATE
        </Btn>
        <Btn small variant="ghost" color={C.red} onClick={onDelete}>
          DELETE
        </Btn>
      </div>
    </div>
  )
}
