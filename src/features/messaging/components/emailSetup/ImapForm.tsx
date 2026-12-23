'use client'
import { C, Field, Input, Select, exo, mono } from '@/shared/ui/kit'
import type { ConnectForm, TestPart } from '../../hooks/useConnectForm'
import { PRESETS, type Func, type Kind } from '../../lib/emailSetup'

function TestResult({ label, r }: { label: string; r: TestPart }) {
  if (!r) return null
  return (
    <div style={{ fontFamily: exo, fontSize: 13, color: r.ok ? C.green : C.red }}>
      {r.ok ? `✓ ${label} works` : `✗ ${r.error}`}
    </div>
  )
}

function ServerFields({ form }: { form: ConnectForm }) {
  const { f, set } = form
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 80px', gap: 10, alignItems: 'end' }}>
      <Field label="INCOMING SERVER (IMAP)" required>
        <Input
          value={f.imap_host}
          onChange={e => set('imap_host', e.target.value)}
          placeholder="mail.yourcompany.com"
        />
      </Field>
      <Field label="PORT">
        <Input value={f.imap_port} onChange={e => set('imap_port', e.target.value.replace(/\D/g, ''))} />
      </Field>
      <Field label="SSL">
        <Select
          value={f.imap_ssl ? 'on' : 'off'}
          onChange={v => set('imap_ssl', v === 'on')}
          options={[
            { value: 'on', label: 'On' },
            { value: 'off', label: 'Off' },
          ]}
        />
      </Field>
      <Field label="OUTGOING SERVER (SMTP)" required>
        <Input
          value={f.smtp_host}
          onChange={e => set('smtp_host', e.target.value)}
          placeholder="mail.yourcompany.com"
        />
      </Field>
      <Field label="PORT">
        <Input value={f.smtp_port} onChange={e => set('smtp_port', e.target.value.replace(/\D/g, ''))} />
      </Field>
      <Field label="SSL">
        <Select
          value={f.smtp_ssl ? 'on' : 'off'}
          onChange={v => set('smtp_ssl', v === 'on')}
          options={[
            { value: 'on', label: 'On' },
            { value: 'off', label: 'Off (STARTTLS)' },
          ]}
        />
      </Field>
    </div>
  )
}

/** Connecting by the servers of the mailbox */
export function ImapForm({ form, kind, func }: { form: ConnectForm; kind: Kind; func?: Func }) {
  const { email, preset, f, set, test, reconnect } = form
  const note = PRESETS.find(p => p.key === preset)?.note
  return (
    <>
      <Field label="PROVIDER">
        <Select
          value={preset}
          onChange={v => form.choosePreset(v)}
          options={PRESETS.map(p => ({ value: p.key, label: p.label }))}
        />
      </Field>
      {note && (
        <div
          style={{
            fontFamily: exo,
            fontSize: 13,
            color: C.sec,
            background: C.bg,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: '8px 12px',
          }}
        >
          {note}
        </div>
      )}
      <ServerFields form={form} />
      <Field label="USERNAME (USUALLY THE EMAIL ADDRESS)">
        <Input
          value={f.username}
          onChange={e => set('username', e.target.value)}
          placeholder={email || 'same as email'}
        />
      </Field>
      <Field
        label={reconnect ? 'PASSWORD (LEAVE EMPTY TO KEEP THE SAVED ONE)' : 'PASSWORD OR APP PASSWORD'}
        required={!reconnect}
      >
        <Input
          type="password"
          autoComplete="new-password"
          value={f.password}
          onChange={e => set('password', e.target.value)}
        />
      </Field>
      <Field label="SENDER NAME (OPTIONAL)">
        <Input
          value={f.display_name}
          onChange={e => set('display_name', e.target.value)}
          placeholder={kind === 'shared' ? `${func?.name || ''} team` : 'Your name'}
        />
      </Field>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
        THE PASSWORD IS STORED ENCRYPTED AND IS NEVER SHOWN AGAIN. TEST THE CONNECTION BEFORE SAVING.
      </div>
      {test && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <TestResult label="Reading mail (IMAP)" r={test.imap} />
          <TestResult label="Sending mail (SMTP)" r={test.smtp} />
        </div>
      )}
    </>
  )
}
