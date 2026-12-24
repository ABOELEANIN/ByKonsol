'use client'
// The list behind SYSTEM TOOLS: all tools with how much each is used, the filters, switching off and deleting.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { refusal } from '@/shared/ui/refusal'
import { rowsOf, unread } from '@/shared/lib/answers'
import type { SystemTool } from '@/lib/tools'
import { toolUsage } from '../../data/admin'
import { deleteSystemTool, systemTools, updateSystemTool } from '../../data/tables'
import { deleteQuestion, filterTools, type ToolUsage } from '../../lib/toolSpec'
import type { Flash } from './useToolDraft'

export function useTools(flash: Flash) {
  const supabase = useMemo(() => createClient(), [])
  const [tools, setTools] = useState<SystemTool[]>([])
  const [usage, setUsage] = useState<Record<string, ToolUsage>>({})
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')

  const load = useCallback(async () => {
    const [t, u] = await Promise.all([systemTools(supabase), toolUsage(supabase)])
    const failed = unread(t, u)
    setWhy(failed)
    if (failed) return // without its use, a tool that steps need would be deleted without a word
    setTools(rowsOf<SystemTool>(t.data))
    setUsage(Object.fromEntries(rowsOf<ToolUsage>(u.data).map(x => [x.code, x])))
    setLoading(false)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  async function remove(t: SystemTool) {
    if (!window.confirm(deleteQuestion(t, usage[t.code]))) return
    const refused = refusal(await deleteSystemTool(supabase, t.id))
    if (refused) return flash(refused, false)
    flash('Tool deleted')
    load()
  }
  async function switchTo(t: SystemTool, next: SystemTool['status']) {
    const refused = refusal(await updateSystemTool(supabase, t.id, { status: next }))
    if (refused) return flash(refused, false)
    load()
  }

  const shown = useMemo(() => filterTools(tools, q, status), [tools, q, status])
  return { tools, shown, usage, loading, why, load, q, setQ, status, setStatus, remove, switchTo }
}
export type Tools = ReturnType<typeof useTools>
