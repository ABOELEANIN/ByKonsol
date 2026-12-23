'use client'
import { useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import { emailSaveImap, emailSyncNow } from '../data/messaging'
import {
  canSave,
  canTest,
  connectionOf,
  formOf,
  presetAfterEmail,
  presetFor,
  serversOf,
  type Func,
  type Kind,
  type Mailbox,
  type MailForm,
} from '../lib/emailSetup'

/** Result of one side (IMAP or SMTP) of the connection test. */
export type TestPart = { ok: boolean; error?: string } | null | undefined

/** The form that connects a mailbox by its servers: filled by the provider, tested, then saved */
export function useConnectForm({
  kind,
  func,
  mailbox,
  defaultEmail,
  onSaved,
}: {
  kind: Kind
  func?: Func
  mailbox?: Mailbox | null
  defaultEmail: string
  onSaved: () => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const reconnect = !!mailbox?.is_active
  const [email, setEmailText] = useState(mailbox?.email_address || defaultEmail)
  const [preset, setPreset] = useState(mailbox ? 'custom' : presetFor(defaultEmail))
  /** The provider the person chose, or whose servers they changed; null while the address decides */
  const [chosen, setChosen] = useState<string | null>(null)
  const [f, setF] = useState<MailForm>(() => {
    const start = formOf(mailbox)
    return mailbox ? start : { ...start, ...serversOf(presetFor(defaultEmail), defaultEmail, start) }
  })
  const [test, setTest] = useState<{ ok: boolean; imap: TestPart; smtp: TestPart } | null>(null)
  const [busy, setBusy] = useState<'' | 'test' | 'save'>('')
  const [err, setErr] = useState('')
  const round = useRef(0)

  /** The test counts only for what was tested, also when its answer is still to come */
  const forgetTest = () => {
    round.current++
    setTest(null)
  }
  const fill = (key: string) => {
    setPreset(key)
    setF(v => ({ ...v, ...serversOf(key, email, v) }))
    forgetTest()
  }

  const runTest = async () => {
    const mine = ++round.current
    setErr('')
    setBusy('test')
    try {
      const r = await fetch('/api/email/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(connectionOf(email, f)),
      })
      const j = await r.json()
      // what was tested is no longer what stands in the form
      if (mine !== round.current) return setBusy('')
      if (!r.ok && j.error) setErr(j.error)
      else setTest(j)
    } catch (e) {
      setErr(errMsg(e))
    }
    setBusy('')
  }
  const save = async () => {
    setErr('')
    setBusy('save')
    const b = connectionOf(email, f)
    const { data, error } = await emailSaveImap(supabase, {
      p_kind: kind,
      p_function: func?.id || null,
      p_email: b.email,
      p_imap_host: b.imap_host,
      p_imap_port: b.imap_port,
      p_imap_ssl: b.imap_ssl,
      p_smtp_host: b.smtp_host,
      p_smtp_port: b.smtp_port,
      p_smtp_ssl: b.smtp_ssl,
      p_username: b.username,
      p_password: f.password || null,
      p_display_name: f.display_name || null,
    })
    if (error) {
      setErr(errMsg(error))
      setBusy('')
      return
    }
    // eslint-disable-next-line local/answer-read -- the mailbox is saved; its mail also comes with the next regular check
    await emailSyncNow(supabase, { p_kind: kind, p_mailbox: data })
    setBusy('')
    onSaved()
  }

  return {
    ...{ email, preset, f, test, busy, err, reconnect, runTest, save },
    canTest: canTest(email, f) && !busy,
    canSave: canSave(email, f, !!test?.ok, reconnect) && !busy,
    setEmail: (v: string) => {
      setEmailText(v)
      forgetTest()
    },
    emailDone: () => {
      const key = mailbox || test ? null : presetAfterEmail(email, chosen, f)
      if (key) fill(key)
    },
    choosePreset: (key: string) => {
      setChosen(key)
      fill(key)
    },
    set: <K extends keyof MailForm>(k: K, v: MailForm[K]) => {
      if (/^(imap|smtp)_/.test(k)) setChosen(preset)
      setF(x => ({ ...x, [k]: v }))
      if (k !== 'display_name') forgetTest()
    },
  }
}
export type ConnectForm = ReturnType<typeof useConnectForm>
