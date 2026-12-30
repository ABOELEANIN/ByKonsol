'use client'
import type { ReactNode } from 'react'
import { Btn, C, Field, Input, Panel, PasswordInput, exo, mono } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'
import { useWecomKeys } from '../../hooks/useWecomSetup'
import { canSaveWecom, type WecomSetup, type WecomStatus } from '../../lib/wecomScreen'
import { Copyable } from '../Copyable'

const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" style={{ color: C.blue, textDecoration: 'underline' }}>
    {children}
  </a>
)

/** What to do at WeCom, in this order: WeCom accepts our address and our server before it lets the app read messages */
const STEPS: { text: string; href?: string; link?: string }[] = [
  {
    text: 'Register the organization at WeCom and create a self-built app. Copy the corp id from My Company, enter it below and save.',
    href: 'https://work.weixin.qq.com/wework_admin/',
    link: 'WeCom admin',
  },
  {
    text: 'In the app, open Receive messages, paste the three callback values from below and save. WeCom then checks whether it can reach MyLogistics.',
  },
  {
    text: 'Set up the relay server with a fixed IP address and add this IP to the trusted IPs of the app. Enter its address and key below.',
    href: 'https://github.com/ABOELEANIN/ByKonsol/blob/main/docs/wecom.md',
    link: 'How to set up the relay server',
  },
  {
    text: 'Under WeChat Customer Service, create one account for each organization and allow the app to manage them (API).',
  },
  { text: 'Copy the secret of the app, enter it below, test and save. Then choose the organization of each account.' },
]

/** The values that WeCom asks for when it checks the callback address */
function Callback({ setup }: { setup: WecomSetup }) {
  if (!setup.token || !setup.aes_key) return null
  return (
    <>
      <Copyable label="CALLBACK URL" value={setup.callback} />
      <Copyable label="CALLBACK TOKEN" value={setup.token} />
      <Copyable label="ENCODING AES KEY" value={setup.aes_key} />
      <div role="status" style={{ color: setup.callback_ok_at ? C.green : C.amber }}>
        {setup.callback_ok_at ? (
          <>
            <span>✓ WeCom reached MyLogistics on</span> <span>{momentText(setup.callback_ok_at)}</span>
          </>
        ) : (
          'WeCom has not checked this address yet.'
        )}
      </div>
    </>
  )
}

/** Portal Super Admin and Portal Admins: the one ByKONSOL app at WeCom that serves every organization */
export function KeysPanel({
  status,
  setup,
  onSaved,
}: {
  status: WecomStatus
  setup: WecomSetup
  onSaved: () => Promise<void>
}) {
  const { f, set, busy, err, done, save } = useWecomKeys(status, onSaved)
  const keep = ' (LEAVE EMPTY TO KEEP THE SAVED ONE)'
  return (
    <Panel title={`WECOM CONNECTION · PORTAL SUPER ADMIN · ${status.ready ? 'ON' : 'NOT SET UP'}`}>
      <div
        style={{
          ...{ padding: '10px 16px 14px', display: 'flex', flexDirection: 'column', gap: 10 },
          ...{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 },
        }}
      >
        <ol style={{ margin: 0, paddingInlineStart: 18, listStyle: 'decimal' }}>
          {STEPS.map(s => (
            <li key={s.text} style={{ marginBottom: 6 }}>
              <span>{s.text}</span> {s.href && <A href={s.href}>{s.link}</A>}
            </li>
          ))}
        </ol>
        <Field label="CORP ID" required>
          <Input value={f.corp_id} autoComplete="off" onChange={e => set('corp_id', e.target.value)} />
        </Field>
        <Field label={`SECRET OF THE APP${status.ready ? keep : ''}`}>
          <PasswordInput autoComplete="new-password" value={f.secret} onChange={e => set('secret', e.target.value)} />
        </Field>
        <Field label="ADDRESS OF THE RELAY SERVER">
          <Input
            value={f.relay_url}
            placeholder="https://"
            autoComplete="off"
            onChange={e => set('relay_url', e.target.value)}
          />
        </Field>
        <Field label={`KEY OF THE RELAY SERVER${setup.has_relay_key ? keep : ''}`}>
          <PasswordInput
            autoComplete="new-password"
            value={f.relay_key}
            onChange={e => set('relay_key', e.target.value)}
          />
        </Field>
        <div>
          <Btn small onClick={save} disabled={busy || !canSaveWecom(f, setup.has_relay_key)}>
            {busy ? 'TESTING…' : 'TEST AND SAVE'}
          </Btn>
        </div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
          THE KEYS ARE STORED ENCRYPTED AND NEVER SHOWN AGAIN.
        </div>
        {err && (
          <div role="alert" style={{ color: C.red }}>
            {err}
          </div>
        )}
        {done && <div style={{ color: C.green }}>{done}</div>}
        <Callback setup={setup} />
      </div>
    </Panel>
  )
}
