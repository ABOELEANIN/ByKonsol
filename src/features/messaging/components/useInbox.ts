'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { useToast, errMsg } from '@/shared/ui/kit'
import { refusal } from '@/shared/ui/refusal'
import { attachmentUrl } from '../data/files'
import { emailMyMailboxes, emailSyncNow } from '../data/messaging'
import { agentThreadOf, threadById, threadMessages } from '../data/reads'
import { archiveThread, markThreadRead } from '../data/tables'
import {
  boxOfThread,
  boxesOfTab,
  landingTab,
  shownThreads,
  type Agent,
  type Att,
  type Box,
  type Folder,
  type Msg,
  type Thread,
  type ThreadFilter,
} from '../lib/inbox'
import { type ComposeMailbox, type ComposeSource } from '../lib/compose'
import { agentState } from './InboxClientParts'
import { useInboxAgents } from './useInboxAgents'
import { useInboxFolders } from './useInboxFolders'
import { useInboxShipments } from './useInboxShipments'
import { useInboxThreads, type Toast } from './useInboxThreads'
import { unread, whyNot } from '@/shared/lib/answers'

const TAB = 'byk.inbox.tab'
const savedTab = () => {
  try {
    return localStorage.getItem(TAB) || ''
  } catch {
    return ''
  }
}
const asCompose = (b: Box): ComposeMailbox => ({
  kind: b.kind,
  id: b.mailbox_id,
  email: b.email_address,
  label: b.kind === 'personal' ? 'My email' : b.function_name || 'Shared',
})

const inUse = (boxes?: Box[]) => (boxes || []).filter(b => b.is_active)

/** The mailboxes of this person, and the tab that is open: personal, a shared mailbox, or all */
function useMailboxes(supabase: Db, kind?: 'personal' | 'shared', first?: Box[]) {
  const [boxes, setBoxes] = useState<Box[]>(() => inUse(first))
  const [boxesAre, setBoxesAre] = useState({ known: !!first, why: '' })
  const [scope, setScopeRaw] = useState<string>('') // personal | <shared mailbox id>; '' until mailboxes load
  const setScope = (v: string) => {
    setScopeRaw(v)
    try {
      localStorage.setItem(TAB, v)
    } catch {}
  }
  const [read, setRead] = useState(false)
  const shown = useRef('') // the mailboxes on the screen
  const show = useCallback(
    (all: Box[]) => {
      const active = inUse(all)
      const now = JSON.stringify(active.map(b => [b.kind, b.mailbox_id, b.function_name, b.email_address]))
      if (now === shown.current) return // the same ones: the open tab and its list stay
      shown.current = now
      setBoxes(active)
      setScopeRaw(landingTab(active, kind, savedTab()))
      setRead(true)
    },
    [kind],
  )
  const loadBoxes = useCallback(() => {
    emailMyMailboxes(supabase).then(answer => {
      // without an answer the mailboxes that came with the page stay
      if (answer.error && shown.current) return
      setBoxesAre({ known: !answer.error, why: unread(answer) })
      if (answer.data) show(answer.data as Box[])
    })
  }, [supabase, show])
  // The page brings the mailboxes. It can be an older page that the browser kept, so they are asked for once more behind it
  useEffect(() => {
    if (first) show(first)
    loadBoxes()
  }, [first, show, loadBoxes])

  return { boxes, boxesAre, loadBoxes, read, scope, setScope, openTab: setScopeRaw }
}

const answerTo = (open: Thread, l: Msg): ComposeSource => ({
  thread_id: open.id,
  subject: open.subject || l.subject || '',
  last: {
    from: l.from_address,
    from_name: l.from_name,
    to: l.to_addresses || [],
    cc: l.cc_addresses || [],
    sent_at: l.sent_at,
    html: l.body_html,
    text: l.body_text,
    message_id: l.message_id_header || '',
    attachments: (l.attachments || []).map(a => ({ name: a.name, size: a.size })),
  },
})
type ComposeIn = { boxes: Box[]; open: Thread | null; msgs: Msg[]; toast: Toast }
/** The window to write in: a new e-mail, or an answer to the last message of the open one */
function useCompose({ boxes, open, msgs, toast }: ComposeIn) {
  const [compose, setCompose] = useState<{
    box: ComposeMailbox
    source?: ComposeSource | null
    mode: 'new' | 'reply' | 'reply_all' | 'forward'
  } | null>(null)
  const startReply = (mode: 'reply' | 'reply_all' | 'forward') => {
    if (!open || !msgs.length) return
    const b = boxOfThread(boxes, open)
    if (!b) {
      toast('This mailbox is no longer connected', 'error')
      return
    }
    setCompose({
      box: asCompose(b),
      mode,
      source: answerTo(open, msgs[msgs.length - 1]),
    })
  }

  return { compose, setCompose, startReply }
}

type SyncIn = { supabase: Db; toast: Toast; boxes: Box[]; scope: string; load: () => void }
/** CHECK FOR NEW MAIL */
function useSync({ supabase, toast, boxes, scope, load }: SyncIn) {
  const [syncing, setSyncing] = useState(false)
  const syncNow = async () => {
    setSyncing(true)
    for (const b of boxesOfTab(boxes, scope)) {
      const refused = whyNot(await emailSyncNow(supabase, { p_kind: b.kind, p_mailbox: b.mailbox_id }))
      if (refused) {
        setSyncing(false)
        return toast(refused, 'error')
      }
    }
    toast('Checking for new mail — it appears within a minute', 'success')
    setTimeout(() => {
      load() // the tab and folder that are open by then
      setSyncing(false)
    }, 20000)
  }
  return { syncing, syncNow }
}

/** `mailboxes`: those that came with the page, when the server had them in time */
export type InboxIn = { companyId: string; kind?: 'personal' | 'shared'; mailboxes?: Box[] }

export function useInbox({ companyId, kind, mailboxes: first }: InboxIn) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toastNode } = useToast()
  const toast = useCallback((m: string, k: 'success' | 'error' = 'success') => flash(m, k === 'success'), [flash])
  const mailboxes = useMailboxes(supabase, kind, first)
  const { boxes, scope, setScope, openTab } = mailboxes
  const [filter, setFilter] = useState<ThreadFilter>('all')
  const [folder, setFolder] = useState<Folder>('inbox')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Thread | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [msgsFailed, setMsgsFailed] = useState('')
  const deepLinked = useRef(false)
  const reading = useRef('') // the e-mail that was opened last

  const { compose, setCompose, startReply } = useCompose({ boxes, open, msgs, toast })
  const list = useInboxThreads({ supabase, toast, boxes, scope, folder })
  const { threads, setThreads, setLoading, agents, setAgents, pending, load } = list
  useEffect(() => {
    if (mailboxes.read) setLoading(false)
  }, [mailboxes.read, setLoading])
  const { syncing, syncNow } = useSync({ supabase, toast, boxes, scope, load })
  const folderPart = useInboxFolders({ supabase, toast, boxes, scope, folder, setFolder, setOpen, list })
  const shipmentPart = useInboxShipments({ supabase, toast, open, setLinked: list.setLinked })
  const agentPart = useInboxAgents({ supabase, toast, list })

  // /inbox?thread=<id> (from a shipment's Emails section) opens that email straight away.
  useEffect(() => {
    if (deepLinked.current || !boxes.length) return
    const id = new URLSearchParams(window.location.search).get('thread')
    if (!id) return
    deepLinked.current = true
    threadById(supabase, id).then(async ({ data, error }) => {
      if (!data) {
        toast(error ? errMsg(error) : 'That email is not in a mailbox you can open', 'error')
        return
      }
      const t = data as Thread
      openTab(t.user_mailbox_id ? 'personal' : t.mailbox_id || '')
      const agent = await agentThreadOf(supabase, t.id)
      if (agent.error) toast(errMsg(agent.error), 'error')
      if (agent.data) setAgents(m => new Map(m).set(t.id, agent.data as Agent))
      openThread(t)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opens the e-mail named in the address once, when the mailboxes are known
  }, [boxes, supabase])

  const openThread = async (t: Thread) => {
    reading.current = t.id
    setOpen(t)
    setMsgs([])
    setMsgsFailed('')
    shipmentPart.showShipments(t.id)
    const { data, error } = await threadMessages(supabase, t.id)
    // Another e-mail was opened meanwhile. Its messages must stay: an answer goes to the people in the messages shown.
    if (reading.current !== t.id) return
    if (error) {
      setMsgsFailed(errMsg(error))
      return
    }
    setMsgs((data || []) as Msg[])
    if (!t.is_read) {
      const { error: refused } = await markThreadRead(supabase, t.id)
      if (!refused) setThreads(ts => ts.map(x => (x.id === t.id ? { ...x, is_read: true } : x)))
    }
  }

  const download = async (a: Att) => {
    if (!a.storage_path) {
      toast('This attachment was not stored', 'error')
      return
    }
    const { data, error } = await attachmentUrl(supabase, a.storage_path, a.name)
    if (error || !data) {
      toast(errMsg(error), 'error')
      return
    }
    window.open(data.signedUrl, '_blank')
  }

  const archive = async (t: Thread) => {
    const refused = refusal(await archiveThread(supabase, t.id))
    if (refused) return toast(refused, 'error')
    setThreads(ts => ts.filter(x => x.id !== t.id))
    if (open?.id === t.id) setOpen(null)
    toast('Archived. It comes back to the Inbox if someone replies')
  }

  const needYou = threads.filter(t => {
    const a = agents.get(t.id)
    return a && (agentState(a).you || pending.has(a.id))
  }).length
  const personal = boxes.find(b => b.kind === 'personal')
  const defaultBox =
    scope === 'all' || scope === 'personal' ? personal || boxes[0] : boxes.find(b => b.mailbox_id === scope)

  return {
    companyId,
    kind,
    toastNode,
    toast,
    boxes,
    boxesAre: mailboxes.boxesAre,
    loadBoxes: mailboxes.loadBoxes,
    scope,
    setScope,
    filter,
    setFilter,
    agents,
    pending,
    refs: list.refs,
    folder,
    setFolder,
    loading: list.loading,
    listWhy: list.why,
    q,
    setQ,
    open,
    setOpen,
    msgs,
    msgsFailed,
    compose,
    setCompose,
    syncing,
    asCompose,
    load,
    openThread,
    download,
    startReply,
    syncNow,
    shown: shownThreads(threads, q, filter, agents, list.linked),
    archive,
    needYou,
    unread: threads.filter(t => !t.is_read).length,
    personal,
    defaultBox,
    ...folderPart,
    ...shipmentPart,
    ...agentPart,
  }
}
export type InboxM = ReturnType<typeof useInbox>
