'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { Btn, Field, Input, Select } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { wecomPeople } from '../../data/wecom'
import type { Chat } from '../../hooks/useWecom'
import type { Conversation } from '../../lib/wecomScreen'
import { meta } from '../whatsapp/styles'

type Person = { id: string; full_name: string; email: string | null }

/** Managers: who the person is, and the shipment on which the conversation is filed */
export function ContactBar({ c, chat }: { c: Conversation; chat: Chat }) {
  const supabase = useMemo(() => createClient(), [])
  const [open, setOpen] = useState(false)
  const [people, setPeople] = useState<Person[]>([])
  const [why, setWhy] = useState('')
  const [name, setName] = useState(c.name || '')
  const [person, setPerson] = useState(c.partner_contact_id || '')
  const [reference, setReference] = useState(c.shipment || '')
  const load = useCallback(async () => {
    const answer = await wecomPeople(supabase, c.organization_id)
    setWhy(unread(answer))
    setPeople(rowsOf<Person>(answer.data))
  }, [supabase, c.organization_id])
  useEffect(() => {
    if (open) load()
  }, [open, load])
  const choose = (id: string) => {
    setPerson(id)
    const p = people.find(x => x.id === id)
    if (p) setName(p.full_name)
  }
  if (!open)
    return (
      <div style={{ marginTop: 8 }}>
        <Btn small variant="ghost" onClick={() => setOpen(true)}>
          PERSON AND SHIPMENT
        </Btn>
      </div>
    )
  const row = { display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 10 } as const
  return (
    <div>
      <NoAnswer why={why} again={load} />
      <div style={row}>
        <Field label="NAME">
          <Input value={name} maxLength={120} onChange={e => setName(e.target.value)} />
        </Field>
        {people.length > 0 && (
          <Field label="CONTACT AT AN EXTERNAL ORGANIZATION">
            <Select
              value={person}
              onChange={choose}
              options={[
                { value: '', label: 'Not in the list' },
                ...people.map(p => ({ value: p.id, label: p.email ? `${p.full_name} · ${p.email}` : p.full_name })),
              ]}
            />
          </Field>
        )}
        <Btn small disabled={chat.busy} onClick={() => chat.saveContact(name, person)}>
          SAVE
        </Btn>
      </div>
      <div style={row}>
        <Field label="SHIPMENT REFERENCE">
          <Input value={reference} onChange={e => setReference(e.target.value)} />
        </Field>
        <Btn small disabled={chat.busy || !reference.trim()} onClick={() => chat.fileOn(reference)}>
          FILE ON THIS SHIPMENT
        </Btn>
        {c.shipment_id && (
          <Btn small variant="ghost" disabled={chat.busy} onClick={() => chat.fileOn('')}>
            STOP FILING
          </Btn>
        )}
        <Btn small variant="ghost" onClick={() => setOpen(false)}>
          CLOSE
        </Btn>
      </div>
      <div style={{ ...meta, marginTop: 8 }}>
        Messages that are on no shipment yet go there, and so do the next ones. Everybody in your organization can read
        what is filed on a shipment.
      </div>
    </div>
  )
}
