'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { attachmentUrl } from '../data/files'
import { archiveThread, markThreadRead } from '../data/tables'
import {
  agentThreadOf,
  agentThreadsOf,
  emailFolders,
  linkedThreads,
  openThreads,
  pendingAgentMail,
  recentMessageThreads,
  recentShipments,
  shipmentRefs,
  threadById,
  threadMessages,
  threadShipmentLinks,
} from '../data/reads'
import {
  agentEmailApprove,
  agentEmailTakeOver,
  emailLinkShipments,
  emailMyMailboxes,
  emailSyncNow,
  emailUnlinkShipment,
} from '../data/messaging'
import { lastGet, lastPut } from '@/infra/cache/lastSeen'
import { C, exo, mono, useToast, errMsg } from '@/shared/ui/kit'
import { type ComposeMailbox, type ComposeSource } from './Composer'
import { Box, Thread, UFolder, Att, Msg, Folder, Agent, Pending, agentState } from './InboxClientParts'

export function useInbox({ companyId, kind }: { companyId: string; kind?: 'personal' | 'shared' }) {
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
    emailMyMailboxes(supabase).then(({ data }) => {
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
    const { data } = await emailFolders(supabase)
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
    let tq = openThreads(supabase)
    if (folder === 'inbox' || folder === 'sent') {
      // A thread is in Sent when one of its messages was sent from the mailbox; Inbox when one was received.
      // Mail you send to yourself is shown in both Inbox and Sent, as Gmail does. Threads moved to a folder leave the Inbox.
      const own = Array.from(new Set(boxes.map(b => (b.email_address || '').toLowerCase()).filter(Boolean)))
      let mq = recentMessageThreads(supabase)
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
      const ids = Array.from(new Set((m || []).map(r => r.thread_id)))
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
        linkedThreads(supabase, ids),
        agentThreadsOf(supabase, ids),
      ])
      setLinked(new Set((l || []).map(r => r.thread_id)))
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
        aids.length ? pendingAgentMail(supabase, aids) : Promise.resolve({ data: [] }),
        sids.length ? shipmentRefs(supabase, sids) : Promise.resolve({ data: [] }),
      ])
      setPending(new Map(((pd || []) as Pending[]).map(p => [p.agent_thread_id, p])))
      setRefs(new Map((sh || []).map(r => [r.id, r.reference || r.id.slice(0, 8).toUpperCase()])))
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
    threadById(supabase, id).then(async ({ data }) => {
      if (!data) {
        flashRef.current('That email is not in a mailbox you can open', false)
        return
      }
      const t = data as Thread
      setScopeRaw(t.user_mailbox_id ? 'personal' : t.mailbox_id || '')
      const { data: ag } = await agentThreadOf(supabase, t.id)
      if (ag)
        setAgents(m => {
          const n = new Map(m)
          n.set(t.id, ag as Agent)
          return n
        })
      openThread(t)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opens the e-mail named in the address once, when the mailboxes are known
  }, [boxes, supabase])

  const loadShipLinks = useCallback(
    async (threadId: string) => {
      const { data } = await threadShipmentLinks(supabase, threadId)
      const ls = (data || []) as {
        id: string
        shipment_id: string
        linked_by_agent_id: string | null
        via_link_id: string | null
      }[]
      const { data: sh } = ls.length
        ? await shipmentRefs(
            supabase,
            ls.map(l => l.shipment_id),
          )
        : { data: [] }
      const rm = new Map((sh || []).map(r => [r.id, r.reference || r.id.slice(0, 8).toUpperCase()]))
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
    const { data } = await threadMessages(supabase, t.id)
    setMsgs((data || []) as Msg[])
    if (!t.is_read) {
      await markThreadRead(supabase, t.id)
      setThreads(ts => ts.map(x => (x.id === t.id ? { ...x, is_read: true } : x)))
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
    for (const b of targets) await emailSyncNow(supabase, { p_kind: b.kind, p_mailbox: b.mailbox_id })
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
    const { error } = await archiveThread(supabase, t.id)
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
    const { error } = await agentEmailTakeOver(supabase, { p_agent_thread: a.id })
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
    const { error } = await agentEmailApprove(supabase, { p_outbox: p.id, p_approve: approve })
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
      let qq = recentShipments(supabase)
      const v = shipPick.q.trim().replace(/[%,()]/g, ' ')
      if (v) qq = qq.or(`reference.ilike.%${v}%,counterparty_name.ilike.%${v}%`)
      const { data } = await qq
      setShipPick(p => (p ? { ...p, found: (data || []) as NonNullable<typeof shipPick>['found'] } : p))
    }, 250)
    return () => clearTimeout(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- searches only when the typed text changes, not when the answer arrives
  }, [shipPick?.q, supabase])
  const linkShipment = async (shipmentId: string) => {
    if (!open) return
    const { data: u } = await supabase.auth.getUser()
    void u
    const { error } = await emailLinkShipments(supabase, { p_thread: open.id, p_shipments: [shipmentId] })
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
    const { error, data: n } = await emailUnlinkShipment(supabase, {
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

  return {
    companyId,
    kind,
    toastNode,
    toast,
    boxes,
    scope,
    setScope,
    filter,
    setFilter,
    agents,
    pending,
    refs,
    busy,
    shipLinks,
    shipPick,
    setShipPick,
    folder,
    setFolder,
    loading,
    q,
    setQ,
    open,
    setOpen,
    msgs,
    compose,
    setCompose,
    syncing,
    folders,
    newFolder,
    setNewFolder,
    editing,
    setEditing,
    confirmDel,
    setConfirmDel,
    dropOn,
    setDropOn,
    dragging,
    setDragging,
    boxOf,
    asCompose,
    load,
    openThread,
    download,
    startReply,
    boxKey,
    folderBoxKey,
    threadBoxKey,
    boxLabel,
    visibleFolders,
    createFolder,
    renameFolder,
    deleteFolder,
    moveThread,
    dropProps,
    syncNow,
    shown,
    archive,
    takeOver,
    decide,
    linkShipment,
    unlinkShipment,
    needYou,
    unread,
    personal,
    defaultBox,
    chip,
    navItem,
    iconBtn,
  }
}
export type InboxM = ReturnType<typeof useInbox>
