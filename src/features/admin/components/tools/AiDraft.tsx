'use client'
import { useState } from 'react'
import { errorText } from '@/shared/lib/format'
import { Btn, C, Drawer } from '@/shared/ui/kit'
import { cleanSpec, type ToolDraft } from '../../lib/toolSpec'
import { draftWithAi } from './callAi'
import { area } from './parts'

export function AiDraft({ onClose, onDraft }: { onClose: () => void; onDraft: (s: ToolDraft) => void }) {
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function go() {
    setBusy(true)
    setErr('')
    try {
      onDraft(cleanSpec(await draftWithAi(prompt)))
    } catch (e) {
      setErr(errorText(e))
    }
    setBusy(false)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="AI ASSISTANCE"
      title="DESCRIBE THE TOOL"
      width={560}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn color={C.purple} disabled={busy || prompt.trim().length < 8} onClick={go}>
            {busy ? 'DRAFTING…' : 'DRAFT IT'}
          </Btn>
        </>
      }
    >
      <div style={{ fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
        Say what the tool should do. The AI drafts its fields and rules; nothing is saved until the draft is reviewed
        and saved.
      </div>
      <textarea
        aria-label="DESCRIBE THE TOOL"
        rows={7}
        autoFocus
        value={prompt}
        onChange={e => setPrompt(e.target.value)}
        style={area}
        placeholder="e.g. A certificate of origin checker for exports to the EU: the exporter, consignee, HS codes and invoice number must match the commercial invoice, and the form must be stamped by the chamber."
      />
      {err && <div style={{ color: C.red, fontSize: 13 }}>{err}</div>}
    </Drawer>
  )
}
