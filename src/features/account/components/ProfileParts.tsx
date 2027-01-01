'use client'
// The small pieces of MY PROFILE: captions, fields, and the first card with the person's own details.
import Link from '@/shared/lib/nav'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { EmailCodeForm } from '@/features/signup'
import { Badge, Btn, C, Field, Panel, Select, exo, mono } from '@/shared/ui/kit'
import { PasswordBox } from '@/shared/ui/PasswordBox'
import { momentText } from '@/shared/lib/when'
import { initialsOf, roleBadge, type Profile } from '../lib/profile'
import type { ProfileData } from './useProfile'

export const when = (s: string | null) =>
  s
    ? momentText(s, undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—'
const inputStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '9px 12px',
  borderRadius: 6,
  border: '1px solid var(--byk-border, #2a2f3a)',
  background: 'var(--byk-input, transparent)',
  color: 'var(--byk-text)',
  fontFamily: "'Poppins',sans-serif",
  fontSize: 14,
  outline: 'none',
}

const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }

function Caption({ children }: { children: string }) {
  return (
    <span
      style={{
        display: 'block',
        fontFamily: exo,
        fontSize: 12,
        color: C.sec,
        letterSpacing: '0.03em',
        marginBottom: 6,
      }}
    >
      {children}
    </span>
  )
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div style={{ minWidth: 0 }}>
      <Caption>{name}</Caption>
      <div
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontSize: 14,
          color: C.text,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {children || '—'}
      </div>
    </div>
  )
}

export function CardTitle({ children }: { children: string }) {
  return (
    <div
      style={{
        fontFamily: exo,
        fontWeight: 700,
        fontSize: 15,
        color: C.text,
        letterSpacing: '0.03em',
        marginBottom: 14,
      }}
    >
      {children}
    </div>
  )
}

export function Notice({ children }: { children: string }) {
  return (
    <div
      style={{
        border: `1px solid ${C.amber}`,
        borderRadius: 6,
        padding: '10px 14px',
        fontFamily: exo,
        fontSize: 13,
        color: C.amber,
      }}
    >
      {children}
    </div>
  )
}

type TextProps = { name: string; onText: (text: string) => void } & Omit<
  React.ComponentProps<'input'>,
  'name' | 'onChange' | 'style'
>

function TextInput({ name, onText, ...rest }: TextProps) {
  return (
    <label style={{ display: 'block' }}>
      <Caption>{name}</Caption>
      <input {...rest} style={inputStyle} onChange={e => onText(e.target.value)} />
    </label>
  )
}

export function PasswordText({ name, onText, ...rest }: TextProps) {
  return (
    <label style={{ display: 'block' }}>
      <Caption>{name}</Caption>
      <PasswordBox {...rest} aria-label={name} style={inputStyle} onChange={e => onText(e.target.value)} />
    </label>
  )
}

function Who({ p }: { p: Profile }) {
  const role = roleBadge(p.portal_role)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
      <div
        style={{
          width: 52,
          height: 52,
          borderRadius: '50%',
          border: `2px solid ${role?.[1] || C.sec}`,
          color: role?.[1] || C.sec,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: "'Poppins',sans-serif",
          fontWeight: 700,
          fontSize: 18,
          flexShrink: 0,
        }}
      >
        {initialsOf(p.full_name)}
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 600, fontSize: 18, color: C.text }}>
          {p.full_name}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
          {role && <Badge color={role[1]}>{role[0]}</Badge>}
          <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>{p.company}</span>
        </div>
      </div>
    </div>
  )
}

/** The Super Admin changes the own sign-in e-mail: a code goes to the new address first. */
function ChangeEmail({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false)
  if (!open)
    return (
      <div style={{ marginTop: 12 }}>
        <Btn small variant="ghost" onClick={() => setOpen(true)}>
          CHANGE E-MAIL
        </Btn>
      </div>
    )
  return (
    <div style={{ marginTop: 16 }}>
      <Caption>CHANGE E-MAIL</Caption>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginBottom: 12 }}>
        You will sign in with the new address. We send a code to it first.
      </div>
      <EmailCodeForm
        confirmAt="/api/account/email"
        confirmed="Your sign-in e-mail is changed. Use the new address next time"
        onDone={onDone}
      />
    </div>
  )
}

export function DetailsCard({ m, p }: { m: ProfileData; p: Profile }) {
  return (
    <Panel>
      <div style={{ padding: '16px 18px' }}>
        <Who p={p} />
        <CardTitle>MY DETAILS</CardTitle>
        <div style={grid}>
          <TextInput name="FULL NAME" value={m.name} disabled={m.readOnly} onText={m.setName} maxLength={120} />
          <TextInput
            name="PHONE"
            value={m.phone}
            disabled={m.readOnly}
            onText={m.setPhone}
            maxLength={40}
            placeholder="+20 …"
          />
          {m.department.all.length > 0 && (
            <Field label="DEPARTMENT">
              <Select
                value={m.department.chosen}
                onChange={m.department.choose}
                placeholder={m.department.chosen ? undefined : '—'}
                options={m.department.all.map(d => ({ value: d.id, label: d.name }))}
              />
            </Field>
          )}
        </div>
        <div style={{ ...grid, marginTop: 16 }}>
          <Fact name="USERNAME">{p.username && <span style={{ fontFamily: mono }}>{p.username}</span>}</Fact>
          <Fact name="E-MAIL">{p.email}</Fact>
          <Fact name="ORGANIZATION">{p.company}</Fact>
          {!m.department.all.length && <Fact name="DEPARTMENT">{p.department}</Fact>}
          <Fact name="MEMBER SINCE">{when(p.member_since)}</Fact>
          <Fact name="LAST SIGN-IN">{when(p.last_sign_in)}</Fact>
        </div>
        <div style={{ fontFamily: exo, fontSize: 12, color: C.muted, marginTop: 12 }}>
          {p.portal_role === 'super_admin'
            ? 'You sign in with your e-mail. Your role and organization stay fixed, so the portal always keeps its Super Admin.'
            : 'Your username, e-mail, role and organization are managed by your admin.'}
        </div>
        {m.ownEmail && <ChangeEmail onDone={m.read} />}
        <div
          style={{
            display: 'flex',
            gap: 10,
            justifyContent: 'flex-end',
            paddingTop: 12,
            marginTop: 12,
            borderTop: `1px solid ${C.border}`,
          }}
        >
          <Btn small variant="ghost" color={C.muted} disabled={!m.dirty || m.busy} onClick={m.undo}>
            CANCEL
          </Btn>
          <Btn small color={C.green} disabled={!m.dirty || m.busy || m.readOnly} onClick={m.save}>
            SAVE DETAILS
          </Btn>
        </div>
      </div>
    </Panel>
  )
}

export function SecurityCard({ p }: { p: Profile }) {
  return (
    <Panel>
      <div style={{ padding: '16px 18px' }}>
        <CardTitle>SIGN-IN SECURITY</CardTitle>
        <div style={grid}>
          <Fact name="TWO-STEP SIGN-IN">
            <Badge color={p.two_step ? C.green : C.muted}>{p.two_step ? 'ON' : 'OFF'}</Badge>
          </Fact>
          <Fact name="OPEN SESSIONS">
            <span style={{ fontFamily: mono }}>{p.open_sessions}</span>
          </Fact>
        </div>
        <div style={{ paddingTop: 12, marginTop: 12, borderTop: `1px solid ${C.border}` }}>
          <Link href="/security" style={{ color: C.blue, fontFamily: exo, fontSize: 13 }}>
            SET UP TWO-STEP SIGN-IN
          </Link>
        </div>
      </div>
    </Panel>
  )
}
