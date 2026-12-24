'use client'

import { useEffect, useState } from 'react'
import { useToast, C, exo, PageHeader, Empty, Panel } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { useMailboxes, useSignIns } from '../hooks/useMailboxes'
import type { Func, Kind, Mailbox } from '../lib/emailSetup'
import type { ComposeMailbox } from '../lib/compose'
import Composer from './Composer'
import { ConnectDrawer } from './EmailConnectDrawer'
import { OAuthSetup } from './EmailOAuthSetup'
import { MailboxRow } from './emailSetup/MailboxRow'
import { SharedMailboxes } from './emailSetup/SharedMailboxes'

export default function EmailSetupClient({
  companyId,
  companyName,
  isCompanyAdmin,
  myEmail,
}: {
  companyId: string
  companyName: string
  isCompanyAdmin: boolean
  myEmail: string
}) {
  const { flash, node: toast } = useToast()
  const signIns = useSignIns(flash)
  const box = useMailboxes({ companyId, isCompanyAdmin, flash })
  const [editing, setEditing] = useState<{ kind: Kind; func?: Func; mailbox?: Mailbox | null } | null>(null)
  const [composing, setComposing] = useState<ComposeMailbox | null>(null)
  const act = { compose: setComposing, edit: setEditing, syncNow: box.syncNow, disconnect: box.disconnect }
  // Coming from Organisation → CONNECT: scroll to that function's row.
  useEffect(() => {
    if (box.loading || typeof window === 'undefined' || !window.location.hash) return
    const el = document.getElementById(window.location.hash.slice(1))
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.style.outline = `1px solid ${C.blue}`
      setTimeout(() => {
        el.style.outline = ''
      }, 2500)
    }
  }, [box.loading])

  return (
    <div style={{ padding: '24px 32px', maxWidth: 980 }}>
      <PageHeader
        kicker="EMAIL"
        title="E-MAIL SETTINGS"
        sub={`${companyName.toUpperCase()} · CONNECT THE MAILBOXES BYKONSOL READS AND SENDS FROM`}
      />
      {box.loading ? (
        <Empty>LOADING…</Empty>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {signIns.platformAdmin && (
            <OAuthSetup
              provider="google"
              status={signIns.google}
              onSaved={() => {
                signIns.reload()
                flash('Google sign-in saved')
              }}
              onError={m => flash(m, false)}
            />
          )}
          {signIns.platformAdmin && (
            <OAuthSetup
              provider="microsoft"
              status={signIns.microsoft}
              onSaved={() => {
                signIns.reload()
                flash('Microsoft sign-in saved')
              }}
              onError={m => flash(m, false)}
            />
          )}
          <NoAnswer why={box.why} again={box.load} />
          {box.known && (
            <Panel title="MY EMAIL · PERSONAL INBOX">
              <div style={{ padding: '10px 16px 0', fontFamily: exo, fontSize: 13, color: C.sec }}>
                This inbox is private — only you can see it. Not even your organization admin can open it.
              </div>
              <MailboxRow
                kind="personal"
                m={box.personal}
                title="My mailbox"
                sub="No personal mailbox connected yet"
                act={act}
              />
            </Panel>
          )}

          {box.known && isCompanyAdmin && (
            <SharedMailboxes shared={box.shared} depts={box.depts} funcs={box.funcs} act={act} />
          )}
        </div>
      )}
      {editing && (
        <ConnectDrawer
          googleReady={signIns.google.ready}
          microsoftReady={signIns.microsoft.ready}
          kind={editing.kind}
          func={editing.func}
          mailbox={editing.mailbox}
          defaultEmail={editing.kind === 'personal' ? myEmail : ''}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            flash('Mailbox connected. The first sync has started.')
            box.load()
          }}
        />
      )}
      {composing && (
        <Composer
          mailbox={composing}
          companyId={companyId}
          onClose={() => setComposing(null)}
          onSent={() => {
            setComposing(null)
            flash('Email sent')
          }}
        />
      )}
      {toast}
    </div>
  )
}
