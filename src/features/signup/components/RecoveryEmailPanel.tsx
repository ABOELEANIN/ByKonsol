'use client'
// My Profile: the e-mail that receives the "forgot password" link of an account that signs in with a username.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { C, Panel, exo } from '@/shared/ui/kit'
import { recoveryMine } from '../data/signup'
import EmailCodeForm from './EmailCodeForm'

export default function RecoveryEmailPanel({ disabled }: { disabled?: boolean }) {
  const [supabase] = useState(() => createClient())
  const [now, setNow] = useState<string | null>(null)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    const answer = await recoveryMine(supabase)
    setFailed(unread(answer))
    setNow((answer.data as string | null) || null)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  const text = { fontFamily: exo, fontSize: 13, lineHeight: 1.5, color: C.sec }
  return (
    <Panel>
      <div style={{ padding: '16px 18px' }}>
        <div style={{ fontFamily: exo, fontWeight: 700, fontSize: 15, color: C.text, marginBottom: 6 }}>
          RECOVERY E-MAIL
        </div>
        <div style={{ ...text, marginBottom: 14 }}>
          If you forget your password, we send the link to choose a new one to this address.
        </div>
        <NoAnswer why={failed} again={load} />
        {now && (
          <div style={{ ...text, color: C.green, marginBottom: 14 }}>
            <span>Confirmed</span>: <span translate="no">{now}</span>
          </div>
        )}
        <EmailCodeForm confirmed="Your recovery e-mail is confirmed" onDone={load} disabled={disabled} />
      </div>
    </Panel>
  )
}
