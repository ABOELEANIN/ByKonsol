'use client'
import type { Db } from '@/infra/supabase/types'
import { uploadLegalFile } from '../../data/site'
import { lexInboxAdd, lexLinksAdd } from '../../data/platform'
import { useState } from 'react'
import { Badge, Btn, C, Input, Select, errMsg, exo, orb } from '@/shared/ui/kit'
import { LegalRow, day, Link } from './legal-shared'

/** Stores a file for the inbox. One that is stored already is not sent again when the rest was refused. */
function useStoredFile(supabase: Db) {
  const [stored, setStored] = useState<{ file: File; path: string } | null>(null)
  return async (file: File | null) => {
    if (!file) return { path: null, error: null }
    if (stored?.file === file) return { path: stored.path, error: null }
    const path = `${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`
    const { error } = await uploadLegalFile(supabase, path, file)
    if (!error) setStored({ file, path })
    return { path, error }
  }
}

export function Inbox({
  supabase,
  flash,
  onDone,
}: {
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  onDone: () => void
}) {
  const [kind, setKind] = useState('signal')
  const [t, setT] = useState('')
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const store = useStoredFile(supabase)
  const [round, setRound] = useState(0)
  const send = async () => {
    setBusy(true)
    const { path, error: notStored } = await store(file)
    if (notStored) {
      setBusy(false)
      return flash(errMsg(notStored), false)
    }
    const { error } = await lexInboxAdd(supabase, {
      p_kind: file && kind === 'signal' ? 'document' : kind,
      p_title: t,
      p_content: text,
      p_url: url,
      p_file_path: path,
      p_file_name: file?.name || null,
      p_tier: null,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Added — the next run reads it first')
    setT('')
    setText('')
    setUrl('')
    setFile(null)
    setRound(round + 1)
    onDone()
  }
  return (
    <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
        Paste a WhatsApp or group message, a link, or attach a decree, circular or a whole export. Group messages are
        treated as unverified signals until an official source confirms them.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Select
          value={kind}
          onChange={setKind}
          style={{ width: 200 }}
          options={[
            { value: 'signal', label: 'Message or news' },
            { value: 'document', label: 'Official document' },
            { value: 'bulk', label: 'Bulk export (many laws)' },
          ]}
        />
        <Input
          placeholder="Short title (optional)"
          value={t}
          onChange={e => setT(e.target.value)}
          style={{ flex: '1 1 220px' }}
        />
      </div>
      <textarea
        value={text}
        onChange={e => setText(e.target.value)}
        rows={4}
        placeholder="Paste text here (any language)"
        dir="auto"
        style={{
          fontFamily: exo,
          fontSize: 14,
          padding: 10,
          borderRadius: 8,
          border: `1px solid ${C.border}`,
          background: C.bg,
          color: C.text,
        }}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Input
          placeholder="https://… (optional)"
          value={url}
          onChange={e => setUrl(e.target.value)}
          style={{ flex: '1 1 260px' }}
        />
        <input
          key={round}
          type="file"
          aria-label="File to send"
          onChange={e => setFile(e.target.files?.[0] || null)}
          style={{ fontFamily: exo, fontSize: 13, color: C.sec }}
        />
        <Btn onClick={send} disabled={busy || (!text && !url && !file)}>
          {busy ? 'ADDING…' : 'ADD TO INBOX'}
        </Btn>
      </div>
    </div>
  )
}

export function GiveLinks({
  supabase,
  flash,
  items,
  onDone,
}: {
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  items: LegalRow[]
  onDone: () => void
}) {
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const urls = text
    .split(/[\s,]+/)
    .map(s => s.trim())
    .filter(Boolean)
  const send = async () => {
    setBusy(true)
    const { data, error } = await lexLinksAdd(supabase, { p_urls: urls, p_note: note })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(data ? `${data} link${data === 1 ? '' : 's'} sent — read on the next run` : 'Already waiting to be read')
    setText('')
    setNote('')
    onDone()
  }
  const recent = items.filter(x => x.url).slice(0, 6)
  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${C.purple}`,
        borderRadius: 10,
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ fontFamily: orb, fontSize: 15, color: C.text }}>Give the engine a link to read</div>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
        Paste one or more links: a decree, a gazette page, a ministry or SCZone announcement, an article, or an index
        page of laws. The engine opens each one, judges the source itself, registers every law it can prove, and notes
        deadlines. Pages behind a login or paywall are skipped and marked.
      </div>
      <textarea
        value={text}
        onChange={e => setText(e.target.value)}
        rows={3}
        placeholder={'https://…\nhttps://…'}
        dir="ltr"
        aria-label="Links for the engine to read, one per line"
        style={{
          fontFamily: exo,
          fontSize: 14,
          padding: 10,
          borderRadius: 8,
          border: `1px solid ${C.border}`,
          background: C.bg,
          color: C.text,
        }}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Input
          placeholder="What to look for (optional), e.g. new release rules for SCZone"
          value={note}
          onChange={e => setNote(e.target.value)}
          style={{ flex: '1 1 320px' }}
        />
        <Btn onClick={send} disabled={busy || urls.length === 0}>
          {busy ? 'SENDING…' : urls.length > 1 ? `SEND ${urls.length} LINKS` : 'SEND LINK'}
        </Btn>
      </div>
      {recent.length > 0 && (
        <div
          style={{
            borderTop: `1px solid ${C.border}`,
            paddingTop: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {recent.map(x => (
            <div
              key={x.id}
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                flexWrap: 'wrap',
                fontFamily: exo,
                fontSize: 13,
                color: C.sec,
              }}
            >
              <Badge color={x.status === 'done' ? C.green : x.status === 'failed' ? C.red : C.amber}>
                {x.status === 'pending' ? 'WAITING' : x.status === 'done' ? 'READ' : 'NOT READ'}
              </Badge>
              <Link href={x.url}>{x.url.length > 70 ? x.url.slice(0, 70) + '…' : x.url}</Link>
              {x.result && <span style={{ color: C.text }}>{x.result}</span>}
              <span style={{ marginInlineStart: 'auto', color: C.faint }}>{day(x.uploaded_at)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
