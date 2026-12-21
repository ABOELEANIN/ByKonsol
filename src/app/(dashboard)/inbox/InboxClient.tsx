'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { lastGet, lastPut } from '@/lib/lastSeen'
import { Btn, C, exo, mono, PageHeader, useToast, errMsg } from '@/components/ui/kit'
import Composer, { type ComposeMailbox, type ComposeSource } from '@/components/email/Composer'
import { escapeHtml, formatSize } from '@/lib/format'

type Box = {
  kind: 'shared' | 'personal'
  mailbox_id: string
  function_name: string | null
  email_address: string
  is_active: boolean
  last_synced_at: string | null
}
type Thread = {
  id: string
  mailbox_id: string | null
  user_mailbox_id: string | null
  subject: string | null
  from_address: string | null
  snippet: string | null
  last_message_at: string | null
  message_count: number
  has_attachments: boolean
  is_read: boolean
  is_archived: boolean
  folder_id: string | null
  initiated_by_agent: boolean
}
type UFolder = {
  id: string
  name: string
  mailbox_id: string | null
  user_mailbox_id: string | null
  display_order: number
}
type Att = { name: string; size: number; mime?: string; storage_path?: string | null }
type Msg = {
  id: string
  from_address: string
  from_name: string | null
  to_addresses: string[] | null
  cc_addresses: string[] | null
  subject: string | null
  body_html: string | null
  body_text: string | null
  sent_at: string | null
  is_sent: boolean
  sent_by_agent: boolean
  message_id_header: string | null
  attachments: Att[] | null
}
type Folder = string // 'inbox' | 'sent' | a folder id
type Agent = {
  id: string
  thread_id: string
  status: string
  intent: string | null
  shipment_id: string | null
  sent_at: string | null
  expires_at: string | null
  follow_up_count: number
  escalation_reason: string | null
  reply_parsed: { summary?: string; decision?: string } | null
  taken_over_at: string | null
}
type Pending = {
  id: string
  agent_thread_id: string
  subject: string | null
  body_html: string | null
  created_at: string
}

/** How an AI-started email stands, in the words a person needs. */
function agentState(a: Agent): { icon: string; label: string; color: string; you: boolean } {
  switch (a.status) {
    case 'awaiting_reply':
      return { icon: '⏳', label: 'WAITING FOR REPLY', color: C.blue, you: false }
    case 'reply_received':
      return { icon: '🤖', label: 'REPLY BEING READ', color: C.purple, you: false }
    case 'action_taken':
      return { icon: '🤖', label: 'DONE BY AI', color: C.green, you: false }
    case 'escalated':
      return { icon: '⚠️', label: 'REPLY NOW', color: C.amber, you: true }
    case 'expired':
      return { icon: '⚠️', label: 'NO REPLY · REPLY NOW', color: C.amber, you: true }
    case 'taken_over':
      return { icon: '👤', label: 'TAKEN OVER', color: C.sec, you: false }
    default:
      return { icon: '🤖', label: a.status.toUpperCase().replace(/_/g, ' '), color: C.sec, you: false }
  }
}
const intentText = (i: string | null) => (i || 'request').replace(/_/g, ' ')

function when(s: string | null) {
  if (!s) return ''
  const d = new Date(s),
    now = new Date()
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

/** Email bodies are shown in a sandboxed frame: no scripts, links open in a new tab. */
function Body({ m }: { m: Msg }) {
  const [h, setH] = useState(120)
  const html =
    m.body_html || `<pre style="white-space:pre-wrap;font-family:inherit">${escapeHtml(m.body_text || '')}</pre>`
  const doc = `<!doctype html><html><head><base target="_blank"><meta charset="utf-8"><style>body{margin:0;font:14px/1.55 -apple-system,Segoe UI,Arial,sans-serif;color:#1f2937;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #d1d5db;color:#4b5563}</style></head><body>${html}</body></html>`
  return (
    <iframe
      title="message"
      sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
      srcDoc={doc}
      onLoad={e => {
        try {
          const b = (e.target as HTMLIFrameElement).contentDocument?.body
          if (b) setH(Math.min(2400, b.scrollHeight + 24))
        } catch {}
      }}
      style={{ width: '100%', height: h, border: 0, background: '#fff', borderRadius: 6 }}
    />
  )
}

export default function InboxClient({ companyId, kind }: { companyId: string; kind?: 'personal' | 'shared' }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toastNode } = useToast()
  const flashRef = useRef(flash)
  flashRef.current = flash
  const toast = (m: string, kind: 'success' | 'error' = 'success') => flashRef.current(m, kind === 'success')
  const [boxes, setBoxes] = useState<Box[]>([])
  const [scope, setScopeRaw] = useState<string>('') // personal | <shared mailbox id>; '' until mailboxes load
  const setScope = (v: string) => {
    setScopeRaw(v)
    try {
      localStorage.setItem('byk.inbox.tab', v)
    } catch {}
  }
  const [filter, setFilter] = useState<'all' | 'unread' | 'agent' | 'linked'>('all')
  const [linked, setLinked] = useState<Set<string>>(new Set())
  const [agents, setAgents] = useState<Map<string, Agent>>(new Map())
  const [pending, setPending] = useState<Map<string, Pending>>(new Map())
  const [refs, setRefs] = useState<Map<string, string>>(new Map())
  const [busy, setBusy] = useState<string | null>(null)
  const [shipLinks, setShipLinks] = useState<
    {
      id: string
      shipment_id: string
      reference: string
      linked_by_agent_id: string | null
      via_link_id?: string | null
    }[]
  >([])
  const [shipPick, setShipPick] = useState<{
    q: string
    found: { id: string; reference: string | null; module_code: string | null; counterparty_name: string | null }[]
  } | null>(null)
  const deepLinked = useRef(false)
  const [folder, setFolder] = useState<Folder>('inbox')
  const [threads, setThreads] = useState<Thread[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Thread | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [compose, setCompose] = useState<{
    box: ComposeMailbox
    source?: ComposeSource | null
    mode: 'new' | 'reply' | 'reply_all' | 'forward'
  } | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [folders, setFolders] = useState<UFolder[]>([])
  const [newFolder, setNewFolder] = useState<{ name: string; box: string } | null>(null)
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [dropOn, setDropOn] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)

  const boxOf = useCallback(
    (t: Thread) =>
      boxes.find(b => (b.kind === 'personal' ? b.mailbox_id === t.user_mailbox_id : b.mailbox_id === t.mailbox_id)),
    [boxes],
  )
  const asCompose = (b: Box): ComposeMailbox => ({
    kind: b.kind,
    id: b.mailbox_id,
    email: b.email_address,
    label: b.kind === 'personal' ? 'My email' : b.function_name || 'Shared',
  })

  useEffect(() => {
    supabase.rpc('fn_email_my_mailboxes').then(({ data }) => {
      const list = ((data || []) as Box[]).filter(b => b.is_active)
      setBoxes(list)
      // Landing tab: the last one used, else the first shared mailbox, else My Inbox.
      let saved = ''
      try {
        saved = localStorage.getItem('byk.inbox.tab') || ''
      } catch {}
      const ok = (v: string) =>
        v === 'personal'
          ? list.some(b => b.kind === 'personal')
          : list.some(b => b.kind === 'shared' && b.mailbox_id === v)
      const first = list.find(b => b.kind === 'shared')
      if (kind === 'personal') setScopeRaw(list.some(b => b.kind === 'personal') ? 'personal' : '')
      else if (kind === 'shared')
        setScopeRaw(saved && saved !== 'personal' && ok(saved) ? saved : first ? first.mailbox_id : '')
      else
        setScopeRaw(
          saved && ok(saved)
            ? saved
            : first
              ? first.mailbox_id
              : list.some(b => b.kind === 'personal')
                ? 'personal'
                : '',
        )
      setLoading(false)
    })
  }, [supabase, kind])
  const loadFolders = useCallback(async () => {
    const { data } = await supabase
      .from('email_folders')
      .select('id,name,mailbox_id,user_mailbox_id,display_order')
      .order('display_order')
      .order('name')
    setFolders((data || []) as UFolder[])
  }, [supabase])
  useEffect(() => {
    loadFolders()
  }, [loadFolders])

  const load = useCallback(async () => {
    if (!scope) return
    // show the list seen last time at once, then reload it
    const lk = `inbox:${scope}:${folder}`
    const seen = await lastGet<Thread[]>(supabase, lk)
    if (seen) {
      setThreads(seen)
      setLoading(false)
    } else setLoading(true)
    const cols =
      'id,mailbox_id,user_mailbox_id,subject,from_address,snippet,last_message_at,message_count,has_attachments,is_read,is_archived,folder_id,initiated_by_agent'
    let tq = supabase
      .from('email_threads')
      .select(cols)
      .eq('is_archived', false)
      .order('last_message_at', { ascending: false })
      .limit(300)
    if (folder === 'inbox' || folder === 'sent') {
      // A thread is in Sent when one of its messages was sent from the mailbox; Inbox when one was received.
      // Mail you send to yourself is shown in both Inbox and Sent, as Gmail does. Threads moved to a folder leave the Inbox.
      const own = Array.from(new Set(boxes.map(b => (b.email_address || '').toLowerCase()).filter(Boolean)))
      let mq = supabase.from('email_messages').select('thread_id').order('sent_at', { ascending: false }).limit(1000)
      if (folder === 'sent') mq = mq.eq('is_sent', true)
      else
        mq = mq.or(
          [
            'is_sent.eq.false',
            ...own.map(a => `to_addresses.cs.{"${a}"}`),
            ...own.map(a => `cc_addresses.cs.{"${a}"}`),
          ].join(','),
        )
      const { data: m, error: me } = await mq
      if (me) {
        flashRef.current(errMsg(me), false)
        setLoading(false)
        return
      }
      const ids = Array.from(new Set((m || []).map((r: any) => r.thread_id)))
      if (!ids.length) {
        setThreads([])
        setLoading(false)
        lastPut(supabase, lk, [])
        return
      }
      tq = tq.in('id', ids.slice(0, 300))
      if (folder === 'inbox') tq = tq.is('folder_id', null)
    } else {
      tq = tq.eq('folder_id', folder)
    }
    if (scope === 'personal') tq = tq.not('user_mailbox_id', 'is', null)
    else if (scope !== 'all') tq = tq.eq('mailbox_id', scope)
    const { data, error } = await tq
    if (error) flashRef.current(errMsg(error), false)
    const list = (data || []) as Thread[]
    setThreads(list)
    setLoading(false)
    if (!error) lastPut(supabase, lk, list)
    if (list.length) {
      const ids = list.map(t => t.id)
      const [{ data: l }, { data: ag }] = await Promise.all([
        supabase.from('shipment_email_links').select('thread_id').in('thread_id', ids),
        supabase
          .from('agent_email_threads')
          .select(
            'id,thread_id,status,intent,shipment_id,sent_at,expires_at,follow_up_count,escalation_reason,reply_parsed,taken_over_at',
          )
          .in('thread_id', ids),
      ])
      setLinked(new Set((l || []).map((r: any) => r.thread_id)))
      const am = new Map<string, Agent>(((ag || []) as Agent[]).map(a => [a.thread_id, a]))
      setAgents(am)
      const aids = Array.from(am.values()).map(a => a.id)
      const sids = Array.from(
        new Set(
          Array.from(am.values())
            .map(a => a.shipment_id)
            .filter(Boolean),
        ),
      ) as string[]
      const [{ data: pd }, { data: sh }] = await Promise.all([
        aids.length
          ? supabase
              .from('agent_email_outbox')
              .select('id,agent_thread_id,subject,body_html,created_at')
              .eq('status', 'needs_approval')
              .in('agent_thread_id', aids)
          : Promise.resolve({ data: [] as any[] }),
        sids.length
          ? supabase.from('shipments').select('id,reference').in('id', sids)
          : Promise.resolve({ data: [] as any[] }),
      ])
      setPending(new Map(((pd || []) as Pending[]).map(p => [p.agent_thread_id, p])))
      setRefs(new Map((sh || []).map((r: any) => [r.id, r.reference || r.id.slice(0, 8).toUpperCase()])))
    } else {
      setLinked(new Set())
      setAgents(new Map())
      setPending(new Map())
    }
  }, [supabase, folder, scope, boxes])
  useEffect(() => {
    load()
  }, [load])

  // /inbox?thread=<id> (from a shipment's Emails section) opens that email straight away.
  useEffect(() => {
    if (deepLinked.current || !boxes.length) return
    const id = new URLSearchParams(window.location.search).get('thread')
    if (!id) return
    deepLinked.current = true
    supabase
      .from('email_threads')
      .select(
        'id,mailbox_id,user_mailbox_id,subject,from_address,snippet,last_message_at,message_count,has_attachments,is_read,is_archived,folder_id,initiated_by_agent',
      )
      .eq('id', id)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!data) {
          flashRef.current('That email is not in a mailbox you can open', false)
          return
        }
        const t = data as Thread
        setScopeRaw(t.user_mailbox_id ? 'personal' : t.mailbox_id || '')
        const { data: ag } = await supabase
          .from('agent_email_threads')
          .select(
            'id,thread_id,status,intent,shipment_id,sent_at,expires_at,follow_up_count,escalation_reason,reply_parsed,taken_over_at',
          )
          .eq('thread_id', t.id)
          .maybeSingle()
        if (ag)
          setAgents(m => {
            const n = new Map(m)
            n.set(t.id, ag as Agent)
            return n
          })
        openThread(t)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxes, supabase])

  const loadShipLinks = useCallback(
    async (threadId: string) => {
      const { data } = await supabase
        .from('shipment_email_links')
        .select('id,shipment_id,linked_by_agent_id,via_link_id')
        .eq('thread_id', threadId)
      const ls = (data || []) as {
        id: string
        shipment_id: string
        linked_by_agent_id: string | null
        via_link_id: string | null
      }[]
      const { data: sh } = ls.length
        ? await supabase
            .from('shipments')
            .select('id,reference')
            .in(
              'id',
              ls.map(l => l.shipment_id),
            )
        : { data: [] as any[] }
      const rm = new Map((sh || []).map((r: any) => [r.id, r.reference || r.id.slice(0, 8).toUpperCase()]))
      setShipLinks(ls.map(l => ({ ...l, reference: rm.get(l.shipment_id) || 'Shipment' })))
    },
    [supabase],
  )
  const openThread = async (t: Thread) => {
    setOpen(t)
    setMsgs([])
    setShipLinks([])
    setShipPick(null)
    loadShipLinks(t.id)
    const { data } = await supabase
      .from('email_messages')
      .select(
        'id,from_address,from_name,to_addresses,cc_addresses,subject,body_html,body_text,sent_at,is_sent,sent_by_agent,message_id_header,attachments',
      )
      .eq('thread_id', t.id)
      .order('sent_at', { ascending: true })
    setMsgs((data || []) as Msg[])
    if (!t.is_read) {
      await supabase.from('email_threads').update({ is_read: true }).eq('id', t.id)
      setThreads(ts => ts.map(x => (x.id === t.id ? { ...x, is_read: true } : x)))
    }
  }

  const download = async (a: Att) => {
    if (!a.storage_path) {
      toast('This attachment was not stored', 'error')
      return
    }
    const { data, error } = await supabase.storage
      .from('email-attachments')
      .createSignedUrl(a.storage_path, 300, { download: a.name })
    if (error || !data) {
      toast(errMsg(error), 'error')
      return
    }
    window.open(data.signedUrl, '_blank')
  }

  const startReply = (mode: 'reply' | 'reply_all' | 'forward') => {
    if (!open || !msgs.length) return
    const b = boxOf(open)
    if (!b) {
      toast('This mailbox is no longer connected', 'error')
      return
    }
    const l = msgs[msgs.length - 1]
    setCompose({
      box: asCompose(b),
      mode,
      source: {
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
      },
    })
  }

  const boxKey = (b: Box) => (b.kind === 'personal' ? 'p:' : 's:') + b.mailbox_id
  const folderBoxKey = (f: UFolder) => (f.user_mailbox_id ? 'p:' + f.user_mailbox_id : 's:' + f.mailbox_id)
  const threadBoxKey = (t: Thread) => (t.user_mailbox_id ? 'p:' + t.user_mailbox_id : 's:' + t.mailbox_id)
  const boxLabel = (k: string) => {
    const b = boxes.find(x => boxKey(x) === k)
    return !b ? '' : b.kind === 'personal' ? 'My email' : b.function_name || b.email_address
  }
  const visibleFolders = folders.filter(
    f => scope === 'all' || (scope === 'personal' ? !!f.user_mailbox_id : f.mailbox_id === scope),
  )

  const folderApi = async (body: Record<string, unknown>) => {
    try {
      const r = await fetch('/api/email/folders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const j = await r.json()
      if (!j.ok) toast(j.error || 'Something went wrong', 'error')
      else if (j.warning) toast(j.warning, 'error')
      return j as { ok: boolean; id?: string; warning?: string; error?: string }
    } catch (e) {
      toast(errMsg(e), 'error')
      return { ok: false }
    }
  }
  const createFolder = async () => {
    if (!newFolder) return
    const name = newFolder.name.trim()
    if (!name) {
      setNewFolder(null)
      return
    }
    const [k, id] = [newFolder.box.slice(0, 1), newFolder.box.slice(2)]
    setNewFolder(null)
    const j = await folderApi({ action: 'create', kind: k === 'p' ? 'personal' : 'shared', mailbox_id: id, name })
    if (!j.ok) {
      setNewFolder({ name, box: newFolder.box })
      return
    }
    await loadFolders()
    if (j.id) {
      setFolder(j.id)
      setOpen(null)
    }
  }
  const renameFolder = async () => {
    if (!editing) return
    const name = editing.name.trim()
    if (!name) {
      setEditing(null)
      return
    }
    const id = editing.id
    setEditing(null)
    await folderApi({ action: 'rename', id, name })
    loadFolders()
  }
  const deleteFolder = async (id: string) => {
    setConfirmDel(null)
    const j = await folderApi({ action: 'delete', id })
    if (!j.ok) return
    if (folder === id) setFolder('inbox')
    await loadFolders()
    load()
    if (!j.warning) toast('Folder deleted. Its emails are back in the Inbox')
  }
  /** Moves a conversation into a folder, or back to the Inbox when target is null. */
  const moveThread = async (threadId: string, target: string | null) => {
    const t = threads.find(x => x.id === threadId)
    if (!t) return
    if ((t.folder_id || null) === target) return
    if (target) {
      const f = folders.find(x => x.id === target)
      if (f && folderBoxKey(f) !== threadBoxKey(t)) {
        toast(
          `That folder belongs to ${boxLabel(folderBoxKey(f))}. Emails can only move within their own mailbox`,
          'error',
        )
        return
      }
    }
    const j = await folderApi({ action: 'move', thread_id: threadId, folder_id: target })
    if (!j.ok) return
    if (folder !== 'sent') setThreads(ts => ts.filter(x => x.id !== threadId))
    else setThreads(ts => ts.map(x => (x.id === threadId ? { ...x, folder_id: target } : x)))
    if (open?.id === threadId) {
      if (folder !== 'sent') setOpen(null)
      else setOpen({ ...open, folder_id: target })
    }
    if (!j.warning) toast(target ? `Moved to ${folders.find(f => f.id === target)?.name}` : 'Moved to Inbox')
  }
  const dropProps = (target: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (Array.from(e.dataTransfer.types).includes('text/x-byk-thread')) {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDropOn(target ?? 'inbox')
      }
    },
    onDragLeave: () => setDropOn(d => (d === (target ?? 'inbox') ? null : d)),
    onDrop: (e: React.DragEvent) => {
      const id = e.dataTransfer.getData('text/x-byk-thread')
      setDropOn(null)
      setDragging(null)
      if (id) {
        e.preventDefault()
        moveThread(id, target)
      }
    },
  })

  const syncNow = async () => {
    setSyncing(true)
    const targets =
      scope === 'all'
        ? boxes
        : scope === 'personal'
          ? boxes.filter(b => b.kind === 'personal')
          : boxes.filter(b => b.mailbox_id === scope)
    for (const b of targets) await supabase.rpc('fn_email_sync_now', { p_kind: b.kind, p_mailbox: b.mailbox_id })
    toast('Checking for new mail — it appears within a minute', 'success')
    setTimeout(() => {
      load()
      setSyncing(false)
    }, 20000)
  }

  const shown = threads.filter(
    t =>
      (!q || `${t.subject} ${t.from_address} ${t.snippet}`.toLowerCase().includes(q.toLowerCase())) &&
      (filter === 'all' ||
        (filter === 'unread' && !t.is_read) ||
        (filter === 'agent' && (t.initiated_by_agent || agents.has(t.id))) ||
        (filter === 'linked' && linked.has(t.id))),
  )
  const archive = async (t: Thread) => {
    const { error } = await supabase.from('email_threads').update({ is_archived: true }).eq('id', t.id)
    if (error) {
      toast(errMsg(error), 'error')
      return
    }
    setThreads(ts => ts.filter(x => x.id !== t.id))
    if (open?.id === t.id) setOpen(null)
    toast('Archived. It comes back to the Inbox if someone replies')
  }
  const takeOver = async (a: Agent) => {
    setBusy(a.id)
    const { error } = await supabase.rpc('fn_agent_email_take_over', { p_agent_thread: a.id })
    setBusy(null)
    if (error) {
      toast(errMsg(error), 'error')
      return
    }
    setAgents(m => {
      const n = new Map(m)
      n.set(a.thread_id, { ...a, status: 'taken_over', taken_over_at: new Date().toISOString() })
      return n
    })
    setPending(m => {
      const n = new Map(m)
      n.delete(a.id)
      return n
    })
    toast('Taken over. The AI stops following up on this email; you reply from here')
  }
  const decide = async (p: Pending, approve: boolean) => {
    setBusy(p.id)
    const { error } = await supabase.rpc('fn_agent_email_approve', { p_outbox: p.id, p_approve: approve })
    setBusy(null)
    if (error) {
      toast(errMsg(error), 'error')
      return
    }
    setPending(m => {
      const n = new Map(m)
      n.delete(p.agent_thread_id)
      return n
    })
    toast(approve ? 'Follow-up approved. It goes out within 2 minutes' : 'Follow-up rejected. It will not be sent')
  }
  useEffect(() => {
    if (!shipPick) return
    const h = setTimeout(async () => {
      let qq = supabase
        .from('v_shipments')
        .select('id,reference,module_code,counterparty_name')
        .order('created_at', { ascending: false })
        .limit(10)
      const v = shipPick.q.trim().replace(/[%,()]/g, ' ')
      if (v) qq = qq.or(`reference.ilike.%${v}%,counterparty_name.ilike.%${v}%`)
      const { data } = await qq
      setShipPick(p => (p ? { ...p, found: (data || []) as any[] } : p))
    }, 250)
    return () => clearTimeout(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shipPick?.q, supabase])
  const linkShipment = async (shipmentId: string) => {
    if (!open) return
    const { data: u } = await supabase.auth.getUser()
    void u
    const { error } = await supabase.rpc('fn_email_link_shipments', { p_thread: open.id, p_shipments: [shipmentId] })
    if (error) {
      toast(errMsg(error), 'error')
      return
    }
    loadShipLinks(open.id)
    setLinked(s => new Set(s).add(open.id))
    toast('Linked. Every earlier and later email of this conversation is linked too')
  }
  const unlinkShipment = async (id: string) => {
    if (!open) return
    const sl = shipLinks.find(l => l.id === id)
    if (!sl) return
    const { error, data: n } = await supabase.rpc('fn_email_unlink_shipment', {
      p_thread: open.id,
      p_shipment: sl.shipment_id,
    })
    if (error || !n) {
      toast(error ? errMsg(error) : 'Only the person who linked it, or an admin, can unlink this', 'error')
      return
    }
    toast('Unlinked from the whole conversation')
    const left = shipLinks.filter(l => l.shipment_id !== sl.shipment_id)
    setShipLinks(left)
    if (!left.length)
      setLinked(s => {
        const n = new Set(s)
        n.delete(open.id)
        return n
      })
  }
  const needYou = threads.filter(t => {
    const a = agents.get(t.id)
    return a && (agentState(a).you || pending.has(a.id))
  }).length
  const unread = threads.filter(t => !t.is_read).length
  const personal = boxes.find(b => b.kind === 'personal')
  const defaultBox =
    scope === 'all' || scope === 'personal' ? personal || boxes[0] : boxes.find(b => b.mailbox_id === scope)

  const chip = (active: boolean) =>
    ({
      fontFamily: mono,
      fontSize: 12,
      letterSpacing: '0.03em',
      padding: '6px 10px',
      borderRadius: 6,
      cursor: 'pointer',
      border: `1px solid ${active ? C.blue : C.border}`,
      background: active ? 'rgba(56,189,248,0.12)' : 'transparent',
      color: active ? C.blue : C.sec,
    }) as const

  const navItem = (active: boolean, over: boolean) => ({
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    width: '100%',
    textAlign: 'left' as const,
    padding: '7px 10px',
    borderRadius: 6,
    cursor: 'pointer',
    fontFamily: exo,
    fontSize: 14,
    border: `1px ${over ? 'dashed' : 'solid'} ${over ? C.blue : 'transparent'}`,
    background: over ? 'rgba(56,189,248,0.16)' : active ? 'rgba(56,189,248,0.10)' : 'transparent',
    color: active || over ? C.blue : C.text,
    fontWeight: active ? 600 : 400,
  })
  const iconBtn = {
    background: 'none',
    border: 'none',
    color: C.faint,
    cursor: 'pointer',
    fontSize: 13,
    padding: '2px 4px',
  } as const

  return (
    <div>
      {toastNode}
      <PageHeader
        kicker="EMAIL"
        title={
          kind === 'personal' ? 'Corporate Personal Inbox' : kind === 'shared' ? 'Corporate Shared Inbox' : 'Inbox'
        }
        sub={
          boxes.length ? `${boxes.length} mailbox${boxes.length > 1 ? 'es' : ''} connected` : 'No mailbox connected yet'
        }
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn variant="ghost" onClick={syncNow} disabled={syncing || !boxes.length}>
              {syncing ? 'Checking…' : 'Check mail'}
            </Btn>
            <Btn
              onClick={() => defaultBox && setCompose({ box: asCompose(defaultBox), mode: 'new' })}
              disabled={!defaultBox}
            >
              Compose
            </Btn>
          </div>
        }
      />

      {!(kind === 'shared'
        ? boxes.some(b => b.kind === 'shared')
        : kind === 'personal'
          ? boxes.some(b => b.kind === 'personal')
          : boxes.length) ? (
        <div style={{ padding: 30, border: `1px dashed ${C.border}`, borderRadius: 10, color: C.sec, fontFamily: exo }}>
          {kind === 'shared' ? (
            <>
              No shared mailbox is available to you yet. Shared mailboxes belong to job functions (for example Foreign
              Inbound); they are connected in{' '}
              <a href="/email-setup" style={{ color: C.blue }}>
                Email Setup
              </a>{' '}
              and shown to the people who hold that function.
            </>
          ) : (
            <>
              Connect your corporate email in{' '}
              <a href="/email-setup" style={{ color: C.blue }}>
                Email Setup
              </a>{' '}
              to see your messages here.
            </>
          )}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
            {kind !== 'personal' &&
              boxes
                .filter(b => b.kind === 'shared')
                .map(b => (
                  <button
                    key={b.mailbox_id}
                    style={chip(scope === b.mailbox_id)}
                    onClick={() => {
                      setScope(b.mailbox_id)
                      setOpen(null)
                    }}
                    title={b.email_address}
                  >
                    📬 {b.function_name || b.email_address}
                  </button>
                ))}
            {kind === 'shared' ? null : personal ? (
              <button
                style={chip(scope === 'personal')}
                onClick={() => {
                  setScope('personal')
                  setOpen(null)
                }}
                title={personal.email_address}
              >
                👤 My Inbox
              </button>
            ) : (
              <a href="/email-setup" style={{ ...chip(false), textDecoration: 'none' }}>
                👤 Connect my inbox
              </a>
            )}
            <span style={{ width: 10 }} />
            {(['all', 'unread', 'agent', 'linked'] as const).map(f => (
              <button key={f} onClick={() => setFilter(f)} style={{ ...chip(filter === f), fontSize: 12 }}>
                {f === 'all'
                  ? 'ALL'
                  : f === 'unread'
                    ? 'UNREAD'
                    : f === 'agent'
                      ? `🤖 AGENT${needYou ? ` · ${needYou} NEED YOU` : ''}`
                      : '🔗 SHIPMENT'}
              </button>
            ))}
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search subject or sender"
              style={{
                marginLeft: 'auto',
                minWidth: 220,
                background: 'transparent',
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: '6px 10px',
                color: C.text,
                fontFamily: exo,
                fontSize: 14,
              }}
            />
          </div>

          <div
            className="byk-inbox"
            style={{
              display: 'grid',
              gridTemplateColumns: open ? '190px minmax(240px, 360px) 1fr' : '190px 1fr',
              gap: 14,
              alignItems: 'start',
            }}
          >
            <nav aria-label="Folders" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {[
                { id: 'inbox', label: 'Inbox', drop: true },
                { id: 'sent', label: 'Sent', drop: false },
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => {
                    setFolder(f.id)
                    setOpen(null)
                  }}
                  {...(f.drop ? dropProps(null) : {})}
                  style={navItem(folder === f.id, f.drop && dropOn === 'inbox')}
                >
                  <span style={{ flex: 1 }}>{f.label}</span>
                  {f.id === 'inbox' && folder === 'inbox' && unread > 0 && (
                    <span style={{ fontFamily: mono, fontSize: 12, color: C.blue }}>{unread}</span>
                  )}
                </button>
              ))}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  margin: '14px 4px 4px',
                }}
              >
                <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>Folders</span>
                <button
                  title="New folder"
                  onClick={() => setNewFolder({ name: '', box: defaultBox ? boxKey(defaultBox) : '' })}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: C.blue,
                    cursor: 'pointer',
                    fontFamily: exo,
                    fontSize: 13,
                  }}
                >
                  + New
                </button>
              </div>
              {newFolder && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    padding: 6,
                    border: `1px solid ${C.border}`,
                    borderRadius: 6,
                  }}
                >
                  <input
                    autoFocus
                    value={newFolder.name}
                    maxLength={60}
                    placeholder="Folder name"
                    onChange={e => setNewFolder({ ...newFolder, name: e.target.value })}
                    onKeyDown={e => {
                      if (e.key === 'Enter') createFolder()
                      if (e.key === 'Escape') setNewFolder(null)
                    }}
                    style={{
                      background: 'transparent',
                      border: `1px solid ${C.border}`,
                      borderRadius: 4,
                      padding: '5px 8px',
                      color: C.text,
                      fontFamily: exo,
                      fontSize: 14,
                    }}
                  />
                  {boxes.length > 1 && (
                    <select
                      value={newFolder.box}
                      onChange={e => setNewFolder({ ...newFolder, box: e.target.value })}
                      style={{
                        background: C.bg,
                        border: `1px solid ${C.border}`,
                        borderRadius: 4,
                        padding: '4px 6px',
                        color: C.text,
                        fontFamily: exo,
                        fontSize: 13,
                      }}
                    >
                      {boxes.map(b => (
                        <option key={boxKey(b)} value={boxKey(b)}>
                          In {boxLabel(boxKey(b))}
                        </option>
                      ))}
                    </select>
                  )}
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Btn small onClick={createFolder} disabled={!newFolder.name.trim()}>
                      Create
                    </Btn>
                    <Btn small variant="ghost" onClick={() => setNewFolder(null)}>
                      Cancel
                    </Btn>
                  </div>
                </div>
              )}
              {!visibleFolders.length && !newFolder && (
                <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: '2px 8px', lineHeight: 1.45 }}>
                  Create a folder, then drag emails onto it.
                </div>
              )}
              {visibleFolders.map(f =>
                editing?.id === f.id ? (
                  <input
                    key={f.id}
                    autoFocus
                    value={editing.name}
                    maxLength={60}
                    onChange={e => setEditing({ ...editing, name: e.target.value })}
                    onBlur={renameFolder}
                    onKeyDown={e => {
                      if (e.key === 'Enter') renameFolder()
                      if (e.key === 'Escape') setEditing(null)
                    }}
                    style={{
                      background: 'transparent',
                      border: `1px solid ${C.blue}`,
                      borderRadius: 6,
                      padding: '6px 8px',
                      color: C.text,
                      fontFamily: exo,
                      fontSize: 14,
                    }}
                  />
                ) : confirmDel === f.id ? (
                  <div
                    key={f.id}
                    style={{
                      padding: '6px 8px',
                      border: `1px solid ${C.red}`,
                      borderRadius: 6,
                      fontFamily: exo,
                      fontSize: 13,
                      color: C.sec,
                    }}
                  >
                    Delete “{f.name}”? Its emails go back to the Inbox.
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <Btn small color={C.red} onClick={() => deleteFolder(f.id)}>
                        Delete
                      </Btn>
                      <Btn small variant="ghost" onClick={() => setConfirmDel(null)}>
                        Keep
                      </Btn>
                    </div>
                  </div>
                ) : (
                  <div key={f.id} className="byk-folder" style={{ position: 'relative' }}>
                    <button
                      onClick={() => {
                        setFolder(f.id)
                        setOpen(null)
                      }}
                      onDoubleClick={() => setEditing({ id: f.id, name: f.name })}
                      {...dropProps(f.id)}
                      title={scope === 'all' && boxes.length > 1 ? `${f.name} · ${boxLabel(folderBoxKey(f))}` : f.name}
                      style={{
                        ...navItem(folder === f.id, dropOn === f.id),
                        opacity: dragging && dragging !== folderBoxKey(f) ? 0.4 : 1,
                      }}
                    >
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        📁 {f.name}
                      </span>
                    </button>
                    <span
                      className="byk-folder-actions"
                      style={{ position: 'absolute', right: 4, top: 5, display: 'flex', gap: 2 }}
                    >
                      <button title="Rename" onClick={() => setEditing({ id: f.id, name: f.name })} style={iconBtn}>
                        ✎
                      </button>
                      <button title="Delete folder" onClick={() => setConfirmDel(f.id)} style={iconBtn}>
                        ✕
                      </button>
                    </span>
                  </div>
                ),
              )}
            </nav>

            <div
              style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', background: C.surface }}
            >
              {loading ? (
                <div style={{ padding: 20, color: C.faint, fontFamily: mono, fontSize: 13 }}>Loading…</div>
              ) : !shown.length ? (
                <div style={{ padding: 20, color: C.sec, fontFamily: exo, fontSize: 14 }}>
                  {q
                    ? 'Nothing matches that search.'
                    : folder === 'sent'
                      ? 'Nothing sent yet. Emails you send from ByKonsol or Gmail appear here.'
                      : folder === 'inbox'
                        ? filter !== 'all'
                          ? 'Nothing matches this filter.'
                          : 'No emails in the last 30 days.'
                        : 'This folder is empty. Drag emails here from the Inbox.'}
                </div>
              ) : (
                shown.map(t => {
                  const b = boxOf(t)
                  const ag = agents.get(t.id),
                    st = ag ? agentState(ag) : null,
                    pd = ag ? pending.get(ag.id) : undefined
                  return (
                    <button
                      key={t.id}
                      onClick={() => openThread(t)}
                      draggable
                      onDragStart={e => {
                        e.dataTransfer.setData('text/x-byk-thread', t.id)
                        e.dataTransfer.effectAllowed = 'move'
                        setDragging(threadBoxKey(t))
                      }}
                      onDragEnd={() => {
                        setDragging(null)
                        setDropOn(null)
                      }}
                      title="Drag onto a folder to move it"
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        padding: '11px 14px',
                        cursor: 'grab',
                        background:
                          open?.id === t.id
                            ? 'rgba(56,189,248,0.08)'
                            : st?.you
                              ? 'rgba(251,191,36,0.07)'
                              : 'transparent',
                        border: 0,
                        borderBottom: `1px solid ${C.border}`,
                        borderLeft: `3px solid ${st?.you || pd ? C.amber : 'transparent'}`,
                        color: C.text,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                        {!t.is_read && (
                          <span style={{ width: 7, height: 7, borderRadius: 7, background: C.blue, flex: 'none' }} />
                        )}
                        <span
                          style={{
                            fontFamily: exo,
                            fontSize: 14,
                            fontWeight: t.is_read ? 400 : 700,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            flex: 1,
                          }}
                        >
                          {t.from_address || '—'}
                        </span>
                        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, flex: 'none' }}>
                          {when(t.last_message_at)}
                        </span>
                      </div>
                      <div
                        style={{
                          fontFamily: exo,
                          fontSize: 14,
                          fontWeight: t.is_read ? 400 : 600,
                          marginTop: 2,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {t.subject || '(no subject)'}
                        {t.message_count > 1 && (
                          <span style={{ color: C.faint, fontWeight: 400 }}> ({t.message_count})</span>
                        )}
                      </div>
                      <div
                        style={{
                          fontFamily: exo,
                          fontSize: 13,
                          color: C.sec,
                          marginTop: 2,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {t.has_attachments && '📎 '}
                        {t.snippet}
                      </div>
                      {st && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 5 }}>
                          <span
                            style={{
                              fontFamily: mono,
                              fontSize: 12,
                              letterSpacing: '0.03em',
                              color: st.color,
                              border: `1px solid ${st.color}`,
                              borderRadius: 4,
                              padding: '1px 6px',
                            }}
                          >
                            {st.icon} {st.label}
                          </span>
                          {pd && (
                            <span
                              style={{
                                fontFamily: mono,
                                fontSize: 12,
                                letterSpacing: '0.03em',
                                color: C.amber,
                                border: `1px solid ${C.amber}`,
                                borderRadius: 4,
                                padding: '1px 6px',
                              }}
                            >
                              FOLLOW-UP NEEDS OK
                            </span>
                          )}
                          {ag?.shipment_id && (
                            <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, padding: '2px 0' }}>
                              🔗 {refs.get(ag.shipment_id) || 'SHIPMENT'}
                            </span>
                          )}
                        </div>
                      )}
                      {(scope === 'all' && b) || (folder === 'sent' && t.folder_id) ? (
                        <div
                          style={{
                            fontFamily: mono,
                            fontSize: 12,
                            color: C.faint,
                            marginTop: 4,
                            letterSpacing: '0.03em',
                          }}
                        >
                          {scope === 'all' && b
                            ? b.kind === 'personal'
                              ? 'MY EMAIL'
                              : (b.function_name || b.email_address).toUpperCase()
                            : ''}
                          {folder === 'sent' && t.folder_id
                            ? `${scope === 'all' && b ? ' · ' : ''}📁 ${(folders.find(f => f.id === t.folder_id)?.name || '').toUpperCase()}`
                            : ''}
                        </div>
                      ) : null}
                    </button>
                  )
                })
              )}
            </div>

            {open && (
              <div
                style={{
                  border: `1px solid ${C.border}`,
                  borderRadius: 10,
                  background: C.surface,
                  padding: 16,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 10,
                    alignItems: 'flex-start',
                    marginBottom: 12,
                  }}
                >
                  <h2 style={{ margin: 0, fontFamily: exo, fontSize: 17, color: C.text }}>
                    {open.subject || '(no subject)'}
                  </h2>
                  <div style={{ display: 'flex', gap: 6, flex: 'none' }}>
                    <Btn small onClick={() => startReply('reply')}>
                      Reply
                    </Btn>
                    <Btn small variant="ghost" onClick={() => startReply('reply_all')}>
                      Reply all
                    </Btn>
                    <Btn small variant="ghost" onClick={() => startReply('forward')}>
                      Forward
                    </Btn>
                    {(() => {
                      const opts = folders.filter(f => folderBoxKey(f) === threadBoxKey(open))
                      return (
                        <select
                          aria-label="Move to folder"
                          value={open.folder_id || ''}
                          onChange={e => moveThread(open.id, e.target.value || null)}
                          style={{
                            background: C.bg,
                            border: `1px solid ${C.border}`,
                            borderRadius: 6,
                            padding: '4px 6px',
                            color: C.text,
                            fontFamily: exo,
                            fontSize: 13,
                          }}
                        >
                          <option value="">{open.folder_id ? 'Move to Inbox' : 'In Inbox'}</option>
                          {opts.map(f => (
                            <option key={f.id} value={f.id}>
                              {open.folder_id === f.id ? `In ${f.name}` : `Move to ${f.name}`}
                            </option>
                          ))}
                        </select>
                      )
                    })()}
                    <Btn small variant="ghost" onClick={() => setShipPick(p => (p ? null : { q: '', found: [] }))}>
                      Link to shipment
                    </Btn>
                    <Btn small variant="ghost" onClick={() => archive(open)}>
                      Archive
                    </Btn>
                    <Btn small variant="ghost" onClick={() => setOpen(null)}>
                      Close
                    </Btn>
                  </div>
                </div>
                {(shipLinks.length > 0 || shipPick) && (
                  <div
                    style={{
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      marginBottom: 10,
                      fontFamily: exo,
                      fontSize: 13,
                      color: C.sec,
                    }}
                  >
                    {shipLinks.length > 0 && (
                      <span title="The whole conversation is linked: earlier and later emails follow automatically. You can link it to several shipments.">
                        Linked to
                      </span>
                    )}
                    {shipLinks.map(l => (
                      <span
                        key={l.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          border: `1px solid ${C.border}`,
                          borderRadius: 6,
                          padding: '2px 4px 2px 8px',
                        }}
                      >
                        <a
                          href={`/shipments/${l.shipment_id}`}
                          style={{ color: C.blue, fontFamily: mono, fontSize: 13 }}
                        >
                          🔗 {l.reference}
                        </a>
                        {l.via_link_id && (
                          <span
                            title="Linked automatically: same email conversation"
                            style={{ fontFamily: mono, fontSize: 11, color: C.faint }}
                          >
                            AUTO
                          </span>
                        )}
                        {(!l.linked_by_agent_id || !!l.via_link_id) && (
                          <button
                            title="Unlink from the whole conversation"
                            onClick={() => unlinkShipment(l.id)}
                            style={iconBtn}
                          >
                            ✕
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
                {shipPick && (
                  <div
                    style={{
                      border: `1px solid ${C.blue}`,
                      borderRadius: 8,
                      padding: 10,
                      marginBottom: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <input
                      autoFocus
                      value={shipPick.q}
                      onChange={e => setShipPick({ ...shipPick, q: e.target.value })}
                      placeholder="Find a shipment by reference or counterparty"
                      onKeyDown={e => {
                        if (e.key === 'Escape') setShipPick(null)
                      }}
                      style={{
                        background: 'transparent',
                        border: `1px solid ${C.border}`,
                        borderRadius: 6,
                        padding: '6px 10px',
                        color: C.text,
                        fontFamily: exo,
                        fontSize: 14,
                      }}
                    />
                    {shipPick.found
                      .filter(f => !shipLinks.some(l => l.shipment_id === f.id))
                      .map(f => (
                        <button
                          key={f.id}
                          onClick={() => linkShipment(f.id)}
                          style={{
                            textAlign: 'left',
                            background: 'transparent',
                            border: `1px solid ${C.border}`,
                            borderRadius: 6,
                            padding: '6px 10px',
                            cursor: 'pointer',
                            color: C.text,
                            fontFamily: exo,
                            fontSize: 14,
                          }}
                        >
                          <span style={{ fontFamily: mono, fontSize: 13 }}>
                            {f.module_code} {f.reference || f.id.slice(0, 8).toUpperCase()}
                          </span>
                          {f.counterparty_name && <span style={{ color: C.faint }}> · {f.counterparty_name}</span>}
                        </button>
                      ))}
                    {!shipPick.found.length && (
                      <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No shipments match.</div>
                    )}
                    <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
                      The whole conversation is linked: earlier and later emails follow automatically. You can link it
                      to several shipments.
                    </div>
                  </div>
                )}
                {(() => {
                  const a = agents.get(open.id)
                  if (!a) return null
                  const st = agentState(a),
                    pd = pending.get(a.id)
                  const canTake = !['action_taken', 'taken_over'].includes(a.status)
                  return (
                    <div
                      style={{
                        border: `1px solid ${st.you ? C.amber : C.border}`,
                        background: st.you ? 'rgba(251,191,36,0.08)' : 'rgba(168,85,247,0.06)',
                        borderRadius: 8,
                        padding: '10px 12px',
                        marginBottom: 12,
                        fontFamily: exo,
                        fontSize: 14,
                        color: C.text,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em', color: st.color }}>
                          {st.icon} {st.label}
                        </span>
                        <span style={{ flex: 1, minWidth: 180, color: C.sec }}>
                          The ByKonsol AI started this email to ask for{' '}
                          <b style={{ color: C.text }}>{intentText(a.intent)}</b>
                          {a.shipment_id && (
                            <>
                              {' '}
                              on shipment{' '}
                              <a href={`/shipments/${a.shipment_id}`} style={{ color: C.blue }}>
                                {refs.get(a.shipment_id) || 'open'}
                              </a>
                            </>
                          )}
                          .
                          {a.status === 'awaiting_reply' && a.expires_at && (
                            <>
                              {' '}
                              If nobody answers by{' '}
                              {new Date(a.expires_at).toLocaleString([], {
                                day: 'numeric',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                              , it comes back to your team.
                            </>
                          )}
                          {a.follow_up_count > 0 && (
                            <>
                              {' '}
                              {a.follow_up_count} follow-up{a.follow_up_count > 1 ? 's' : ''} sent.
                            </>
                          )}
                        </span>
                        {canTake && (
                          <Btn
                            small
                            color={st.you ? C.amber : undefined}
                            variant={st.you ? undefined : 'ghost'}
                            disabled={busy === a.id}
                            onClick={() => takeOver(a)}
                          >
                            {busy === a.id ? 'Taking over…' : 'Take over'}
                          </Btn>
                        )}
                        {st.you && (
                          <Btn small onClick={() => startReply('reply')}>
                            Reply now
                          </Btn>
                        )}
                      </div>
                      {st.you && a.escalation_reason && (
                        <div style={{ marginTop: 6, color: C.sec }}>Why it came to you: {a.escalation_reason}</div>
                      )}
                      {a.reply_parsed?.summary && (
                        <div style={{ marginTop: 6, color: C.sec }}>
                          What the AI understood from the reply: {a.reply_parsed.summary}
                        </div>
                      )}
                      {a.status === 'taken_over' && (
                        <div style={{ marginTop: 6, color: C.sec }}>
                          A person took this over
                          {a.taken_over_at ? ` on ${new Date(a.taken_over_at).toLocaleDateString()}` : ''}. The AI no
                          longer follows up.
                        </div>
                      )}
                      {pd && (
                        <div style={{ marginTop: 10, borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
                          <div style={{ color: C.text, fontWeight: 600, marginBottom: 6 }}>
                            The AI wants to send a follow-up less than 24 hours after its last email. Send it?
                          </div>
                          <Body
                            m={{
                              id: pd.id,
                              from_address: '',
                              from_name: null,
                              to_addresses: null,
                              cc_addresses: null,
                              subject: pd.subject,
                              body_html: pd.body_html,
                              body_text: null,
                              sent_at: null,
                              is_sent: false,
                              sent_by_agent: true,
                              message_id_header: null,
                              attachments: null,
                            }}
                          />
                          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                            <Btn small disabled={busy === pd.id} onClick={() => decide(pd, true)}>
                              Send follow-up
                            </Btn>
                            <Btn small variant="ghost" disabled={busy === pd.id} onClick={() => decide(pd, false)}>
                              Don’t send
                            </Btn>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })()}
                {!msgs.length && <div style={{ color: C.faint, fontFamily: mono, fontSize: 13 }}>Loading…</div>}
                {msgs.map(m => (
                  <div key={m.id} style={{ borderTop: `1px solid ${C.border}`, padding: '12px 0' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 10,
                        marginBottom: 8,
                        fontFamily: exo,
                        fontSize: 14,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ color: C.text, fontWeight: 600 }}>
                          {m.from_name ? `${m.from_name} ` : ''}
                          <span style={{ color: C.sec, fontWeight: 400 }}>&lt;{m.from_address}&gt;</span>
                          {m.is_sent && (
                            <span style={{ marginLeft: 8, fontFamily: mono, fontSize: 12, color: C.green }}>
                              {m.sent_by_agent ? '🤖 SENT BY AGENT' : 'SENT'}
                            </span>
                          )}
                        </div>
                        <div style={{ color: C.faint, fontSize: 13 }}>
                          To: {(m.to_addresses || []).join(', ')}
                          {m.cc_addresses?.length ? ` · Cc: ${m.cc_addresses.join(', ')}` : ''}
                        </div>
                      </div>
                      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, flex: 'none' }}>
                        {m.sent_at ? new Date(m.sent_at).toLocaleString() : ''}
                      </div>
                    </div>
                    {m.sent_by_agent && (
                      <div style={{ fontFamily: exo, fontSize: 13, color: C.purple, margin: '0 0 6px' }}>
                        🤖 Written and sent by the ByKonsol AI
                      </div>
                    )}
                    <Body m={m} />
                    {!!m.attachments?.length && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                        {m.attachments.map((a, i) => (
                          <button
                            key={i}
                            onClick={() => download(a)}
                            style={{ ...chip(false), fontFamily: exo, fontSize: 13, letterSpacing: 0 }}
                          >
                            📎 {a.name} · {formatSize(a.size)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <style>{`
            .byk-folder .byk-folder-actions { opacity: 0; transition: opacity .12s; }
            .byk-folder:hover .byk-folder-actions, .byk-folder:focus-within .byk-folder-actions { opacity: 1; }
            @media (max-width: 860px) { .byk-inbox { grid-template-columns: 1fr !important; } .byk-folder .byk-folder-actions { opacity: 1; } }
          `}</style>
        </>
      )}

      {compose && (
        <Composer
          mailbox={compose.box}
          source={compose.source}
          mode={compose.mode}
          companyId={companyId}
          onClose={() => setCompose(null)}
          onSent={() => {
            setCompose(null)
            toast('Sent', 'success')
            load()
            if (open) openThread(open)
          }}
        />
      )}
    </div>
  )
}
