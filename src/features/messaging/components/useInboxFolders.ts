'use client'
// The folders of the inbox: make, rename, delete, and move an e-mail into one (by dragging or from a list).
import { useCallback, useEffect, useState, type Dispatch, type DragEvent, type SetStateAction } from 'react'
import type { Db } from '@/infra/supabase/types'
import { unread } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { emailFolders } from '../data/reads'
import { boxKey, boxName, ownerKey, type Box, type Folder, type Thread, type UFolder } from '../lib/inbox'
import type { InboxThreads, Toast } from './useInboxThreads'

const folderOf = (t: { folder_id?: string | null }) => t.folder_id || null

/** Asks the server for a change of folders; the reason is told when it does not happen */
async function askFolders(body: Record<string, unknown>, toast: Toast) {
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

/** Dragging an e-mail onto a folder; `target` null is the Inbox */
function useDrop(moveThread: (threadId: string, target: string | null) => void) {
  const [dropOn, setDropOn] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const dropProps = (target: string | null) => ({
    onDragOver: (e: DragEvent) => {
      if (Array.from(e.dataTransfer.types).includes('text/x-byk-thread')) {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDropOn(target ?? 'inbox')
      }
    },
    onDragLeave: () => setDropOn(d => (d === (target ?? 'inbox') ? null : d)),
    onDrop: (e: DragEvent) => {
      const id = e.dataTransfer.getData('text/x-byk-thread')
      setDropOn(null)
      setDragging(null)
      if (id) {
        e.preventDefault()
        moveThread(id, target)
      }
    },
  })
  return { dropOn, setDropOn, dragging, setDragging, dropProps }
}

export function useInboxFolders({
  supabase,
  toast,
  boxes,
  scope,
  folder,
  setFolder,
  setOpen,
  list: { threads, setThreads, load },
}: {
  supabase: Db
  toast: Toast
  boxes: Box[]
  scope: string
  folder: Folder
  setFolder: (f: Folder) => void
  setOpen: Dispatch<SetStateAction<Thread | null>>
  list: InboxThreads
}) {
  const [folders, setFolders] = useState<UFolder[]>([])
  const [newFolder, setNewFolder] = useState<{ name: string; box: string } | null>(null)
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)

  const loadFolders = useCallback(async () => {
    const answer = await emailFolders(supabase)
    if (answer.error) return toast(unread(answer), 'error') // the folders known before stay
    setFolders((answer.data || []) as UFolder[])
  }, [supabase, toast])
  useEffect(() => {
    loadFolders()
  }, [loadFolders])

  const boxLabel = (k: string) => {
    const b = boxes.find(x => boxKey(x) === k)
    return b ? boxName(b) : ''
  }
  const visibleFolders = folders.filter(
    f => scope === 'all' || (scope === 'personal' ? !!f.user_mailbox_id : f.mailbox_id === scope),
  )

  const folderApi = (body: Record<string, unknown>) => askFolders(body, toast)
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
    const j = await folderApi({ action: 'rename', id, name })
    if (!j.ok) setEditing({ id, name }) // the typed name stays to be corrected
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
    if (!t || folderOf(t) === target) return
    const place = folders.find(x => x.id === target)
    if (place && ownerKey(place) !== ownerKey(t)) {
      toast(
        `That folder belongs to ${boxLabel(ownerKey(place))}. Emails can only move within their own mailbox`,
        'error',
      )
      return
    }
    const j = await folderApi({ action: 'move', thread_id: threadId, folder_id: target })
    if (!j.ok) return
    if (folder !== 'sent') setThreads(ts => ts.filter(x => x.id !== threadId))
    else setThreads(ts => ts.map(x => (x.id === threadId ? { ...x, folder_id: target } : x)))
    // another conversation opened meanwhile stays open
    setOpen(now => (now?.id !== threadId ? now : folder === 'sent' ? { ...now, folder_id: target } : null))
    if (!j.warning) toast(`Moved to ${target ? place?.name : 'Inbox'}`)
  }
  const drop = useDrop(moveThread)

  return {
    folders,
    newFolder,
    setNewFolder,
    editing,
    setEditing,
    confirmDel,
    setConfirmDel,
    ...drop,
    boxLabel,
    visibleFolders,
    createFolder,
    renameFolder,
    deleteFolder,
    moveThread,
  }
}
