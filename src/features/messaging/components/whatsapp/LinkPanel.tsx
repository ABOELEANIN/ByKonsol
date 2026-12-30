'use client'
import { Badge, Btn, C, Field, Input, Panel, exo, mono } from '@/shared/ui/kit'
import { dayText } from '@/shared/lib/when'
import type { WhatsApp } from '../../hooks/useWhatsApp'
import { ALERTS, fmtPhone, isPhone, linkAddress, type Linked } from '../../lib/waScreen'
import { meta } from './styles'

function LinkedPhone({ m, mine }: { m: WhatsApp; mine: Linked }) {
  const { status, setAlert, unlink } = m
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Badge color={C.green}>✓ LINKED</Badge>
        <span style={{ fontFamily: mono, fontSize: 15, color: C.text }}>{fmtPhone(mine.phone)}</span>
        <span style={meta}>SINCE {dayText(mine.verified_at)}</span>
        <span style={{ flex: 1 }} />
        <Btn small variant="ghost" color={C.red} onClick={unlink}>
          UNLINK
        </Btn>
      </div>
      <div style={meta}>SEND ME ON WHATSAPP</div>
      {ALERTS.map(a => (
        <label key={a.key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={mine.alerts?.[a.key] !== false}
            onChange={e => setAlert(a.key, e.target.checked)}
            style={{ marginTop: 3 }}
          />
          <span>
            <span style={{ fontFamily: exo, fontSize: 14, color: C.text }}>{a.label}</span>
            <br />
            <span style={{ fontSize: 12, color: C.muted }}>{a.hint}</span>
          </span>
        </label>
      ))}
      {status?.number && (
        <div style={{ fontSize: 13, color: C.muted }}>
          Messages come from ByKONSOL on {fmtPhone(status.number)}. Save it in your contacts.
        </div>
      )}
    </>
  )
}

function WaitingForCode({ m, pending }: { m: WhatsApp; pending: { code: string; phone: string } }) {
  const { status } = m
  const waLink = linkAddress(status?.number, pending.code)
  return (
    <>
      <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, lineHeight: 1.6 }}>
        Open WhatsApp on the phone with <b>{fmtPhone(pending.phone)}</b> and send this message to ByKONSOL. It is
        already typed in for you:
      </div>
      <div style={{ fontFamily: mono, fontSize: 22, color: C.text, letterSpacing: '0.08em' }}>LINK {pending.code}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {waLink && (
          <a href={waLink} target="_blank" rel="noopener noreferrer">
            <Btn color={C.green}>OPEN WHATSAPP</Btn>
          </a>
        )}
        <Btn variant="ghost" color={C.muted} onClick={m.cancel}>
          CANCEL
        </Btn>
        <span style={meta}>WAITING FOR YOUR MESSAGE… THE CODE WORKS FOR 15 MINUTES</span>
      </div>
      {status?.number && (
        <div style={{ fontSize: 13, color: C.muted }}>
          On a computer? Send it to {fmtPhone(status.number)} from your phone.
        </div>
      )}
    </>
  )
}

function EnterPhone({ m }: { m: WhatsApp }) {
  const { status, phone, setPhone, busy, start } = m
  return (
    <>
      <Field label="MOBILE NUMBER ON WHATSAPP">
        <Input
          value={phone}
          onChange={e => setPhone(e.target.value)}
          placeholder="+20 100 123 4567"
          inputMode="tel"
          onKeyDown={e => {
            if (e.key === 'Enter' && status?.ready) start()
          }}
        />
      </Field>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Btn color={C.green} disabled={busy || !status?.ready || !isPhone(phone)} onClick={start}>
          LINK WHATSAPP
        </Btn>
        <span style={{ fontSize: 12, color: C.muted }}>Include the country code.</span>
      </div>
    </>
  )
}

/** The person's own WhatsApp: linked, waiting for its message, or not linked yet */
export function LinkPanel({ m }: { m: WhatsApp }) {
  const { mine, pending } = m
  return (
    <Panel title="MY WHATSAPP">
      <div style={{ padding: '12px 16px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {mine ? (
          <LinkedPhone m={m} mine={mine} />
        ) : pending ? (
          <WaitingForCode m={m} pending={pending} />
        ) : (
          <EnterPhone m={m} />
        )}
      </div>
    </Panel>
  )
}
