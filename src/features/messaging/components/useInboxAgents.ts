'use client'
// E-mails that the AI started: a person takes one over, or decides about a follow-up.
import { useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'
import { agentEmailApprove, agentEmailTakeOver } from '../data/messaging'
import { without, type Agent, type Pending } from '../lib/inbox'
import type { InboxThreads, Toast } from './useInboxThreads'

export function useInboxAgents({
  supabase,
  toast,
  list: { setAgents, setPending },
}: {
  supabase: Db
  toast: Toast
  list: InboxThreads
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const takeOver = async (a: Agent) => {
    setBusy(a.id)
    const { error } = await agentEmailTakeOver(supabase, { p_agent_thread: a.id })
    setBusy(null)
    if (error) {
      toast(errMsg(error), 'error')
      return
    }
    setAgents(m => new Map(m).set(a.thread_id, { ...a, status: 'taken_over', taken_over_at: new Date().toISOString() }))
    setPending(m => without(m, a.id))
    toast('Taken over. The AI stops following up on this email; you reply from here')
  }
  const decide = async (p: Pending, approve: boolean) => {
    setBusy(p.id)
    const { error } = await agentEmailApprove(supabase, { p_outbox: p.id, p_approve: approve })
    setBusy(null)
    if (error) {
      toast(errMsg(error), 'error')
      return
    }
    setPending(m => without(m, p.agent_thread_id))
    toast(approve ? 'Follow-up approved. It goes out within 2 minutes' : 'Follow-up rejected. It will not be sent')
  }

  return { busy, takeOver, decide }
}
