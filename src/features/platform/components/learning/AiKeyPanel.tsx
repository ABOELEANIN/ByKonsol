'use client'
import type { Db } from '@/infra/supabase/types'
import { flowAiStatus, setAiKey } from '../../data/platform'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { useCallback, useEffect, useState } from 'react'
import { Badge, Btn, C, PasswordInput, Panel, errMsg, exo } from '@/shared/ui/kit'

type St = { connected: boolean; model: string | null; can_set: boolean }

function KeyState({ st }: { st: St }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <Badge color={st.connected ? C.green : C.amber}>{st.connected ? 'KEY SAVED' : 'NO KEY'}</Badge>
      <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
        {st.connected
          ? `Email learning and the workflow AI use this key${st.model ? ` (model ${st.model})` : ''}. Paste a new key to replace it.`
          : 'Without a key, emails wait in the queue and are not learned from. Paste the Anthropic API key to start.'}
      </span>
    </div>
  )
}

// The key goes straight to the encrypted vault through fn_set_ai_key; it is never read back or shown.
export function AiKeyPanel({ supabase, flash }: { supabase: Db; flash: (m: string, ok?: boolean) => void }) {
  const [st, setSt] = useState<St | null>(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    const answer = await flowAiStatus(supabase)
    setFailed(unread(answer))
    if (answer.data) setSt(answer.data as St)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  if (!st) return <NoAnswer why={failed} again={load} />
  const save = async (clear = false) => {
    setBusy(true)
    const { error } = await setAiKey(supabase, { p_key: clear ? '' : key.trim(), p_model: null })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    setKey('')
    flash(clear ? 'AI key removed' : 'AI key saved — email learning starts on its next pass')
    load()
  }
  return (
    <Panel id="ai-key" title={`AI KEY · ${st.connected ? 'SAVED' : 'NOT SAVED'}`}>
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <KeyState st={st} />
        {st.can_set && (
          <form
            onSubmit={e => {
              e.preventDefault()
              if (key.trim()) save()
            }}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
          >
            <div style={{ flex: '1 1 320px' }}>
              <PasswordInput
                eyeName="Show"
                autoComplete="off"
                spellCheck={false}
                value={key}
                onChange={e => setKey(e.target.value)}
                placeholder={st.connected ? 'Paste a new key to replace the saved one' : 'sk-ant-…'}
                aria-label="Anthropic API key"
              />
            </div>
            <Btn type="submit" disabled={busy || !key.trim()}>
              {busy ? 'SAVING…' : st.connected ? 'REPLACE KEY' : 'SAVE KEY'}
            </Btn>
            {st.connected && (
              <Btn variant="ghost" onClick={() => save(true)} disabled={busy}>
                REMOVE KEY
              </Btn>
            )}
          </form>
        )}
        <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
          Stored encrypted in the database vault. It is never shown again, not even here.
        </div>
      </div>
    </Panel>
  )
}
