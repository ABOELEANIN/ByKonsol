'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unread, whyNot } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Btn, C, Field, Input } from '@/shared/ui/kit'
import { aiRecipients } from '../data/reads'
import { deleteAiRecipient, insertAiRecipient } from '../data/tables'
import { recipientPattern } from '../lib/agentTools'

/** The people and domains that the AI agents of an organization may e-mail (public.workflow_ai_recipients). */
export function AiRecipients({
  organization,
  flash,
}: {
  organization: string
  flash: (m: string, ok?: boolean) => void
}) {
  const supabase = createClient()
  const [list, setList] = useState<{ id: string; pattern: string }[] | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    const answer = await aiRecipients(supabase, organization)
    setFailed(unread(answer))
    if (!answer.error) setList(answer.data)
  }, [organization, supabase])
  useEffect(() => {
    load()
  }, [load])

  async function add() {
    const pattern = recipientPattern(typed)
    if (!pattern) return flash('Enter one email address or one domain, e.g. customer.com', false)
    if (list?.some(r => r.pattern === pattern)) return setTyped('')
    setBusy(true)
    const refused = whyNot(await insertAiRecipient(supabase, { tenant_id: organization, pattern }))
    setBusy(false)
    if (refused) return flash(refused, false)
    setTyped('')
    load()
  }
  async function remove(id: string) {
    const refused = whyNot(await deleteAiRecipient(supabase, id))
    if (refused) return flash(refused, false)
    load()
  }

  return (
    <Field label="WHO THE AI MAY EMAIL">
      <div style={{ display: 'grid', gap: 6 }}>
        <NoAnswer why={failed} again={load} />
        {list?.length === 0 && (
          <div style={{ fontSize: 13, color: C.faint }}>
            Nobody yet. The AI agents of this organization send no emails until you add an address or a domain.
          </div>
        )}
        {list?.map(r => (
          <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ flex: 1, fontSize: 14, color: C.text }}>{r.pattern}</span>
            <Btn small variant="ghost" color={C.red} onClick={() => remove(r.id)}>
              DELETE
            </Btn>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8 }}>
          <Input
            value={typed}
            onChange={e => setTyped(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') add()
            }}
            placeholder="name@customer.com or customer.com"
          />
          <Btn small disabled={busy || !typed.trim()} onClick={add}>
            ADD
          </Btn>
        </div>
      </div>
    </Field>
  )
}
