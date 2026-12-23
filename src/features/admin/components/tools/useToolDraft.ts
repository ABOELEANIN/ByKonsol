'use client'
// The tool that is open in the drawer: what is typed, saving it, and the changes of the AI.
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { refusal } from '@/shared/ui/refusal'
import { insertSystemTool, updateSystemTool } from '../../data/tables'
import { improved, toolRow, type ToolDraft } from '../../lib/toolSpec'
import { draftWithAi } from './callAi'

export type Flash = (message: string, ok?: boolean) => void

export function useToolDraft(tool: ToolDraft, onSaved: () => void, flash: Flash) {
  const supabase = createClient()
  const [t, setT] = useState<ToolDraft>(tool)
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const isNew = !tool.id

  async function save() {
    const { problem, row } = toolRow(t)
    if (problem !== null) return flash(problem, false)
    setBusy(true)
    const answer = tool.id ? await updateSystemTool(supabase, tool.id, row) : await insertSystemTool(supabase, row)
    setBusy(false)
    const refused = answer.error?.code === '23505' ? 'Another tool already has this code' : refusal(answer)
    if (refused) return flash(refused, false)
    onSaved()
  }

  async function improve() {
    setAiBusy(true)
    try {
      const spec = await draftWithAi(ask, { ...t, id: undefined })
      setT(x => improved(x, spec))
      setAsk('')
      flash('Draft updated. Review it, then save.')
    } catch (e) {
      flash(errorText(e), false)
    }
    setAiBusy(false)
  }

  return {
    ...{ t, isNew, busy, save, ask, setAsk, aiBusy, improve },
    codeChanged: !isNew && tool.code !== t.code,
    set: (p: ToolDraft) => setT(x => ({ ...x, ...p })),
  }
}
export type ToolDraftState = ReturnType<typeof useToolDraft>
