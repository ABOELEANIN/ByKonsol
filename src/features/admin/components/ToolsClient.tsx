'use client'
import { useState } from 'react'
import { Btn, C, Empty, Input, PageHeader, Select, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { TOOL_STATUS } from '@/lib/tools'
import { blankTool, type ToolDraft } from '../lib/toolSpec'
import { AiDraft } from './tools/AiDraft'
import { ToolCard } from './tools/ToolCard'
import { ToolDrawer } from './tools/ToolDrawer'
import { useTools, type Tools } from './tools/useTools'

function Filters({ m }: { m: Tools }) {
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
      <div style={{ flex: 1, minWidth: 220 }}>
        <Input value={m.q} onChange={e => m.setQ(e.target.value)} placeholder="Search tools" />
      </div>
      <div style={{ width: 180 }}>
        <Select
          value={m.status}
          onChange={m.setStatus}
          placeholder="All statuses"
          options={TOOL_STATUS.map(s => ({ value: s.value, label: s.label }))}
        />
      </div>
    </div>
  )
}

function List({ m, onEdit }: { m: Tools; onEdit: (t: ToolDraft) => void }) {
  if (m.loading) return <Waiting why={m.why} again={m.load} />
  if (!m.shown.length)
    return <Empty>{m.tools.length ? 'NO TOOL MATCHES' : 'NO TOOLS YET. CREATE THE FIRST ONE.'}</Empty>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {m.shown.map(t => (
        <ToolCard
          key={t.id}
          t={t}
          usage={m.usage[t.code]}
          onEdit={onEdit}
          onStatus={s => m.switchTo(t, s)}
          onDelete={() => m.remove(t)}
        />
      ))}
    </div>
  )
}

export default function ToolsClient() {
  const { flash, node: toast } = useToast()
  const m = useTools(flash)
  const [edit, setEdit] = useState<ToolDraft | null>(null)
  const [aiOpen, setAiOpen] = useState(false)
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <PageHeader
        kicker="SETTINGS"
        title="SYSTEM TOOLS"
        sub="The tools steps can use on a shipment. Create, change, switch off or delete any of them."
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn variant="ghost" color={C.purple} onClick={() => setAiOpen(true)}>
              ✦ CREATE WITH AI
            </Btn>
            <Btn onClick={() => setEdit(blankTool())}>+ NEW TOOL</Btn>
          </div>
        }
      />
      <Filters m={m} />
      {!m.loading && <NoAnswer why={m.why} again={m.load} />}
      <List m={m} onEdit={setEdit} />
      {edit && (
        <ToolDrawer
          tool={edit}
          usage={edit.code ? m.usage[edit.code] : undefined}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            m.load()
            flash('Tool saved')
          }}
          flash={flash}
        />
      )}
      {aiOpen && (
        <AiDraft
          onClose={() => setAiOpen(false)}
          onDraft={spec => {
            setAiOpen(false)
            setEdit({ ...blankTool(), ...spec })
          }}
        />
      )}
    </div>
  )
}
