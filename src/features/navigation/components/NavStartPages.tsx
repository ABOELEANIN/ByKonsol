'use client'
// START PAGE AFTER SIGN-IN (Portal Super Admin, 19 Dec 2026). Saved in public.nav_start_pages through fn_nav_start_save.
// The login page asks fn_nav_start_page() right after sign-in and opens that page (default: the usual start page).
import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { MAP_FULL } from '@/infra/session/auth'
import { navStartGet, navStartSave } from '../data/menuEditor'
import { Btn, C, Panel, errMsg, exo } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { useT } from '@/infra/i18n/client'

type Item = { href: string; label: string; roles: string[] }
const SCOPES: { scope: string; label: string }[] = [
  { scope: '*', label: 'Everyone' },
  { scope: 'super_admin', label: 'Portal super admin' },
  { scope: 'portal_admin', label: 'Portal admin' },
  { scope: 'logistics_director', label: 'LOGISTICS DIRECTOR' },
  { scope: 'logistics_manager', label: 'Logistics Manager' },
  { scope: 'stakeholder_admin', label: 'External admin' },
  { scope: 'stakeholder_user', label: 'Internal user' },
]

export default function NavStartPages({ items, flash }: { items: Item[]; flash: (m: string, ok?: boolean) => void }) {
  const t = useT()
  const [val, setVal] = useState<Record<string, string> | null>(null)
  const [saved, setSaved] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const load = async () => {
    const { data, error } = await navStartGet(createClient())
    setWhy(error ? errMsg(error) : '')
    if (error) return
    const v: Record<string, string> = {}
    ;(Array.isArray(data) ? data : []).forEach(r => {
      if (r?.scope && r?.href) v[r.scope] = r.href
    })
    setVal(v)
    setSaved(v)
  }
  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- loads once when the screen opens; load is also called after saving
  if (!val) return <NoAnswer why={why} again={load} />
  const dirty = JSON.stringify(val) !== JSON.stringify(saved)
  const save = async () => {
    setBusy(true)
    const rows = Object.entries(val)
      .filter(([, h]) => !!h)
      .map(([scope, href]) => ({ scope, href }))
    const { error } = await navStartSave(createClient(), { p_rows: rows })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(t('Start pages saved. They apply from the next sign-in.'))
    await load()
  }
  const sel: CSSProperties = {
    background: 'transparent',
    color: C.text,
    border: `1px solid ${C.border}`,
    borderRadius: 4,
    fontFamily: exo,
    fontSize: 13,
    padding: '5px 8px',
    minWidth: 260,
    maxWidth: 360,
  }
  const opts = (scope: string) =>
    items.filter(i => scope === '*' || i.roles.includes(scope) || (scope === 'super_admin' && i.roles.length > 0))
  return (
    <div style={{ marginTop: 20 }}>
      <Panel>
        <div
          style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 700, fontSize: 14, color: C.text, marginBottom: 6 }}
        >
          {t('START PAGE AFTER SIGN-IN')}
        </div>
        <div
          style={{ fontFamily: exo, fontSize: 13, color: C.muted, marginBottom: 12, lineHeight: 1.6, maxWidth: 820 }}
        >
          {t(
            'Pick the page each role opens first after signing in. A role without its own choice uses the Everyone choice. If a person may not open the chosen page, they get the usual start page.',
          )}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(160px,220px) 1fr',
            gap: '8px 16px',
            alignItems: 'center',
            maxWidth: 640,
          }}
        >
          {SCOPES.map(s => (
            <div key={s.scope} style={{ display: 'contents' }}>
              <span
                style={{
                  fontFamily: exo,
                  fontSize: 13,
                  color: s.scope === '*' ? C.text : C.muted,
                  fontWeight: s.scope === '*' ? 700 : 400,
                }}
              >
                {t(s.label)}
              </span>
              <select
                style={sel}
                value={val[s.scope] || ''}
                onChange={e => setVal({ ...val, [s.scope]: e.target.value })}
              >
                <option value="">{s.scope === '*' ? t('Usual start page') : t('Same as Everyone')}</option>
                {opts(s.scope).flatMap(i => [
                  <option key={i.href} value={i.href}>
                    {t(i.label)}
                  </option>,
                  i.href === '/my-map' && (
                    <option key={MAP_FULL} value={MAP_FULL}>
                      {`${t(i.label)} (${t('Full screen')})`}
                    </option>
                  ),
                ])}
              </select>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <Btn onClick={save} disabled={busy || !dirty}>
            {t('SAVE START PAGES')}
          </Btn>
          <Btn variant="ghost" color={C.muted} disabled={!dirty} onClick={() => setVal(saved)}>
            {t('UNDO CHANGES')}
          </Btn>
        </div>
      </Panel>
    </div>
  )
}
