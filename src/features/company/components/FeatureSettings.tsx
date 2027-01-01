'use client'
// DOCUMENT SETTINGS and MAIL settings cards (20 Dec 2026): company ON/OFF switches set by the Logistics Manager.
// MAIL is the master switch; Personal mailbox, Shared mailbox, WhatsApp and WeCom each have their own switch under it.
// Data: public.organization_module_settings (codes DOC, MAIL, MAIL_P, MAIL_S, MAIL_W, MAIL_C) via fn_features_get / fn_feature_save.
// A company with no saved choice keeps everything ON.
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { unread } from '@/shared/lib/answers'
import { C, mono, useToast, Switch } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { featureSave, featuresGet } from '../data/features'
import { NAMES, type Feat } from './Features'

/** Settings page: DOCUMENT SETTINGS card + MAIL card. Only the organization's Logistics Manager sees them, and the Portal Super
 *  Admin for the `company` they picked: without the links, because those pages open for the person's own organization. */
export default function FeatureSettings({ company }: { company?: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [feats, setFeats] = useState<Feat[] | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState('')
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const answer = await featuresGet(supabase, { p_company: company ?? null })
    setWhy(unread(answer))
    if (!answer.data) return
    setFeats(answer.data.features || [])
    setCanEdit(!!answer.data.can_edit)
  }, [company, supabase])
  useEffect(() => {
    void load()
  }, [load])
  if (why && !feats) return <NoAnswer why={why} again={() => void load()} />
  if (!canEdit || !feats) return null
  const get = (c: string) => feats.find(f => f.code === c)
  const mailOn = !!get('MAIL')?.saved
  const opens = (f?: Feat) => !!f?.saved && !company
  async function flip(f: Feat) {
    if (f.parent === 'MAIL' && !mailOn) {
      flash('Switch on Mail first: personal, shared and WhatsApp are part of it', false)
      return
    }
    setBusy(f.code)
    const { data, error } = await featureSave(supabase, { p_code: f.code, p_on: !f.saved, p_company: company })
    setBusy('')
    if (error) {
      flash(error.message, false)
      return
    }
    setFeats(data.features || [])
    window.dispatchEvent(new Event('byk-features-changed'))
    flash('Saved')
  }
  const pop = "'Poppins',sans-serif"
  const note: React.CSSProperties = {
    padding: '12px 20px',
    borderBottom: '1px solid var(--byk-border)',
    fontFamily: pop,
    fontSize: 12,
    color: 'var(--byk-dim)',
  }
  const btn: React.CSSProperties = {
    display: 'inline-block',
    padding: '7px 14px',
    border: '1px solid var(--byk-border)',
    borderRadius: 6,
    fontFamily: mono,
    fontSize: 11,
    color: C.blue,
    textDecoration: 'none',
  }
  const row = (f: Feat | undefined) => {
    if (!f) return null
    const dim = f.parent === 'MAIL' && !mailOn
    return (
      <div key={f.code} style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 10 }}>
        <Switch
          stopPropagation
          on={f.saved}
          onClick={() => flip(f)}
          label={NAMES[f.code]}
          disabled={busy !== '' || dim}
        />
        <span style={{ fontFamily: pop, fontSize: 13, color: dim ? 'var(--byk-dim)' : 'var(--byk-text)' }}>
          {NAMES[f.code]}
        </span>
      </div>
    )
  }
  const doc = get('DOC')
  return (
    <div style={{ display: 'contents' }}>
      <SettingsCard id="documents" icon="document-settings" title="DOCUMENT SETTINGS">
        <div style={note}>
          Header, footer, stamp, signature and watermark for printed documents. When off, the DOCUMENT SETTINGS page is
          hidden for every user of the organization; saved settings are kept.
        </div>
        <div
          style={{
            padding: '14px 20px 6px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          {row(doc)}
          {opens(doc) && (
            <Link href="/document-settings" style={{ ...btn, marginBottom: 10 }}>
              OPEN DOCUMENT SETTINGS
            </Link>
          )}
        </div>
      </SettingsCard>
      <SettingsCard id="mail" icon="mail-box" title="MAIL">
        <div style={note}>
          Mail for the whole organization. When off, e-mail setup, the inboxes and WhatsApp are hidden for every user of
          the organization. Each channel below can also be switched off on its own.
        </div>
        <div
          style={{
            padding: '14px 20px 6px',
            borderBottom: '1px solid var(--byk-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          {row(get('MAIL'))}
          {opens(get('MAIL')) && (
            <Link href="/settings?open=e-mail" style={{ ...btn, marginBottom: 10 }}>
              OPEN E-MAIL SETTINGS
            </Link>
          )}
        </div>
        <div style={{ padding: '14px 20px 6px', marginInlineStart: 16 }}>
          {['MAIL_P', 'MAIL_S', 'MAIL_W', 'MAIL_C'].map(c => row(get(c)))}
        </div>
        {node}
      </SettingsCard>
    </div>
  )
}
