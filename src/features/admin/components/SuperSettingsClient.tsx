'use client'
// Super Admin Settings (2026-12-15): platform-wide switches only the Portal Super Admin can change.
// First section: sign-in security (session limit per user, AI agent / automation check).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { sessionLimits } from '../data/tables'
import { sessionLimitsSave } from '../data/admin'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Btn, C, PageHeader, Panel, errMsg, exo, mono, useToast } from '@/shared/ui/kit'

type Lim = {
  enabled: boolean
  max_mobile: number
  max_browser: number
  idle_minutes: number
  bot_check: boolean
  bot_exempt_super: boolean
  updated_at?: string
}
const num = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 8px',
  fontFamily: mono,
  fontSize: 14,
  width: 80,
} as const
const KEYS: (keyof Lim)[] = ['enabled', 'max_mobile', 'max_browser', 'idle_minutes', 'bot_check', 'bot_exempt_super']

export default function SuperSettingsClient() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [lim, setLim] = useState<Lim | null>(null)
  const [d, setD] = useState<Lim | null>(null)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')

  const load = useCallback(async () => {
    const answer = await sessionLimits(supabase)
    setWhy(unread(answer))
    const { data } = answer
    if (!data) return
    setLim(data)
    setD(data)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  async function save() {
    if (!d) return
    setBusy(true)
    const { data, error } = await sessionLimitsSave(supabase, {
      p_enabled: d.enabled,
      p_max_mobile: Number(d.max_mobile),
      p_max_browser: Number(d.max_browser),
      p_idle_minutes: Number(d.idle_minutes),
      p_bot_check: d.bot_check,
      p_bot_exempt_super: d.bot_exempt_super,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setLim(data)
    setD(data)
    flash('Settings saved')
  }

  const dirty = !!d && !!lim && KEYS.some(k => d[k] !== lim[k])
  const row = (title: string, help: string, control: ReactNode) => (
    <div
      style={{
        display: 'flex',
        gap: 16,
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 0',
        borderTop: `1px solid ${C.border}`,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ flex: '1 1 320px', minWidth: 0 }}>
        <div style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.text }}>{title}</div>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 2 }}>{help}</div>
      </div>
      <div>{control}</div>
    </div>
  )
  const sw = (label: string, on: boolean, set: (v: boolean) => void, disabled?: boolean) => (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={on}
      disabled={disabled}
      onClick={() => set(!on)}
      style={{
        minWidth: 74,
        minHeight: 34,
        borderRadius: 17,
        border: `1px solid ${on ? C.green : C.border}`,
        background: on ? C.green + '22' : C.bg,
        color: disabled ? C.muted : on ? C.green : C.sec,
        fontFamily: exo,
        fontWeight: 700,
        fontSize: 13,
        letterSpacing: '0.03em',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {on ? 'ON' : 'OFF'}
    </button>
  )

  return (
    <div style={{ padding: '24px 32px', maxWidth: 980 }}>
      {node}
      <PageHeader
        kicker="PLATFORM"
        title="SUPER ADMIN SETTINGS"
        sub="PLATFORM-WIDE SETTINGS. ONLY THE PORTAL SUPER ADMIN CAN CHANGE THEM"
      />
      <NoAnswer why={why} again={load} />
      {d && (
        <Panel>
          <div style={{ padding: '16px 18px' }}>
            <div
              style={{
                fontFamily: exo,
                fontWeight: 700,
                fontSize: 15,
                color: C.text,
                letterSpacing: '0.03em',
                marginBottom: 10,
              }}
            >
              SIGN-IN SECURITY
            </div>
            {row(
              'Session limit',
              'A sign-in beyond the limits below signs the user out of all sessions.',
              sw('Session limit', d.enabled, v => setD({ ...d, enabled: v })),
            )}
            {row(
              'Phones per user',
              'Phones and tablets that may be signed in at the same time.',
              <input
                type="number"
                aria-label="Phones per user"
                min={0}
                max={5}
                style={num}
                value={d.max_mobile}
                onChange={e => setD({ ...d, max_mobile: Number(e.target.value) })}
              />,
            )}
            {row(
              'Browsers per user',
              'Computer browsers that may be signed in at the same time.',
              <input
                type="number"
                aria-label="Browsers per user"
                min={0}
                max={5}
                style={num}
                value={d.max_browser}
                onChange={e => setD({ ...d, max_browser: Number(e.target.value) })}
              />,
            )}
            {row(
              'Minutes without activity',
              'A session with no activity for this long stops counting, so a user who forgot to sign out is not thrown out next time.',
              <input
                type="number"
                aria-label="Minutes without activity"
                min={5}
                max={1440}
                style={num}
                value={d.idle_minutes}
                onChange={e => setD({ ...d, idle_minutes: Number(e.target.value) })}
              />,
            )}
            {row(
              'AI agent check',
              'Sign the user out of all sessions when an AI agent, script or other automation is detected in the browser.',
              sw('AI agent check', d.bot_check, v => setD({ ...d, bot_check: v })),
            )}
            {row(
              'Exempt the Portal Super Admin from the AI agent check',
              'When ON, Claude and other tools can still test the app under the Super Admin login.',
              sw(
                'Exempt the Portal Super Admin from the AI agent check',
                d.bot_exempt_super,
                v => setD({ ...d, bot_exempt_super: v }),
                !d.bot_check,
              ),
            )}
            <div
              style={{
                display: 'flex',
                gap: 10,
                justifyContent: 'flex-end',
                paddingTop: 12,
                borderTop: `1px solid ${C.border}`,
              }}
            >
              <a
                href="/admin/sessions"
                style={{ alignSelf: 'center', marginRight: 'auto', color: C.blue, fontFamily: exo, fontSize: 13 }}
              >
                SEE OPEN SESSIONS
              </a>
              <Btn small variant="ghost" color={C.muted} disabled={!dirty || busy} onClick={() => setD(lim)}>
                CANCEL
              </Btn>
              <Btn small color={C.green} disabled={!dirty || busy} onClick={save}>
                SAVE SETTINGS
              </Btn>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}
