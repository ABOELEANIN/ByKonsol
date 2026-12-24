'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { fileWecom, saveWecomContact, uploadWecomFile, wecomConversations, wecomMessages } from '../data/wecom'
import { whatsAppMediaUrl } from '../data/whatsapp'
import { fileFits, type ChatMessage, type Conversation } from '../lib/wecomScreen'

type Flash = (text: string, ok?: boolean) => void
const REFRESH_MS = 15_000

/** Runs now, again every 15 seconds while the window is in front, and when it comes back to the front. */
function useKeptFresh(load: () => void) {
  useEffect(() => {
    load()
    const look = () => document.visibilityState === 'visible' && load()
    const t = setInterval(look, REFRESH_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', look)
    }
  }, [load])
}

/** The conversations the person may see. Without an answer the list stays as it was. */
export function useConversations() {
  const supabase = useMemo(() => createClient(), [])
  const [list, setList] = useState<Conversation[] | null>(null)
  const [why, setWhy] = useState('')
  const reload = useCallback(async () => {
    const { data, error } = await wecomConversations(supabase)
    setWhy(error ? 'The conversations cannot be read now' : '')
    if (!error) setList(rowsOf<Conversation>(data))
  }, [supabase])
  useKeptFresh(reload)
  return { list, why, reload }
}

async function post(body: object): Promise<string> {
  try {
    const r = await fetch('/api/wecom/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    return r.ok ? '' : (await r.json()).error || 'Not sent'
  } catch (e) {
    return errMsg(e)
  }
}

/** One open conversation: its messages, and everything a manager can do with it */
export function useChat(c: Conversation, reloadList: () => Promise<void>, flash: Flash) {
  const supabase = useMemo(() => createClient(), [])
  const [msgs, setMsgs] = useState<ChatMessage[] | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const answer = await wecomMessages(supabase, c.id)
    setWhy(unread(answer))
    if (!answer.error) setMsgs(rowsOf<ChatMessage>(answer.data).reverse())
  }, [supabase, c.id])
  useKeptFresh(load)

  /** Runs a change, says why it did not work, and reads everything again. True when it worked. */
  const run = async (work: () => Promise<string>, done = '') => {
    setBusy(true)
    const problem = await work()
    if (problem) flash(problem, false)
    else if (done) flash(done)
    await Promise.all([load(), reloadList()])
    setBusy(false)
    return !problem
  }
  const sendText = (text: string) => run(() => post({ contact: c.id, text }))
  const sendFile = (file: File) =>
    run(async () => {
      if (!fileFits(file.size)) return 'A file can have up to 16 MB'
      const {
        data: { user },
      } = await supabase.auth.getUser()
      const safe = file.name.replace(/[^\w.-]+/g, '_').slice(-80)
      const path = `${c.organization_id}/outbox/${user?.id}/${Date.now()}-${safe}`
      const { error } = await uploadWecomFile(supabase, path, file)
      if (error) return errMsg(error)
      return post({ contact: c.id, path, name: file.name, mime: file.type || 'application/octet-stream' })
    })
  const fileOn = (reference: string) =>
    run(
      async () => {
        const { error } = await fileWecom(supabase, { p_contact: c.id, p_reference: reference })
        return error ? errMsg(error) : ''
      },
      reference ? 'Filed on the shipment' : 'New messages are no longer filed',
    )
  const saveContact = (name: string, person: string) =>
    run(async () => {
      const { error } = await saveWecomContact(supabase, {
        p_contact: c.id,
        p_name: name,
        p_partner_contact: person || (null as never), // empty = nobody from the list
      })
      return error ? errMsg(error) : ''
    }, 'Saved')
  const openFile = async (path: string) => {
    const { data, error } = await whatsAppMediaUrl(supabase, path)
    if (error || !data) flash('This file cannot be opened', false)
    else window.open(data.signedUrl, '_blank', 'noopener')
  }
  return { msgs, why, again: load, busy, sendText, sendFile, fileOn, saveContact, openFile }
}
export type Chat = ReturnType<typeof useChat>
