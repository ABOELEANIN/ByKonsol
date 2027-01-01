'use client'
// The cards COMMUNICATION SETTINGS and DOCUMENT SETTINGS (docs/adr/0128). The Logistics Manager switches the channels of the organization on and
// off; the settings of a channel stand under the switches, and only while the channel is on. Everybody else sees those settings
// without the switches. Data: public.organization_module_settings (codes DOC, MAIL, MAIL_P, MAIL_S, MAIL_W, MAIL_C) via
// fn_features_get / fn_feature_save. An organization with no saved choice keeps everything ON.
import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import Link from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { unread } from '@/shared/lib/answers'
import { C, mono, useToast, Switch } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard, SettingsGroups } from '@/shared/ui/SettingsCard'
import { featureSave, featuresGet } from '../data/features'
import { NAMES, type Feat } from './Features'

const pop = "'Poppins',sans-serif"
const line = '1px solid var(--byk-border)'
const note: CSSProperties = {
  ...{ padding: '12px 20px', borderBottom: line },
  ...{ fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' },
}
const btn: CSSProperties = {
  ...{ display: 'inline-block', padding: '7px 14px', marginBottom: 10, border: line, borderRadius: 6 },
  ...{ fontFamily: mono, fontSize: 11, color: C.blue, textDecoration: 'none' },
}

function useSwitches(company?: string) {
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
  const get = (c: string) => feats?.find(f => f.code === c)
  async function flip(f: Feat) {
    setBusy(f.code)
    const { data, error } = await featureSave(supabase, { p_code: f.code, p_on: !f.saved, p_company: company })
    setBusy('')
    if (error) return flash(error.message, false)
    setFeats(data.features || [])
    window.dispatchEvent(new Event('byk-features-changed'))
    flash('Saved')
  }
  /** Counts as on until it is known, like everywhere else */
  const on = (c: string) => get(c)?.on !== false
  return { get, on, flip, load, busy, node, may: canEdit && !!feats, unread: feats ? '' : why }
}
type Switches = ReturnType<typeof useSwitches>

function Row({ a, code }: { a: Switches; code: string }) {
  const f = a.get(code)
  if (!f) return null
  const dim = f.parent === 'MAIL' && !a.get('MAIL')?.saved
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 10 }}>
      <Switch
        stopPropagation
        on={f.saved}
        onClick={() => a.flip(f)}
        label={NAMES[code]}
        disabled={a.busy !== '' || dim}
      />
      <span style={{ fontFamily: pop, fontSize: 13, color: dim ? 'var(--byk-dim)' : 'var(--byk-text)' }}>
        {NAMES[code]}
      </span>
    </div>
  )
}

function ChannelSwitches({ a }: { a: Switches }) {
  return (
    <>
      <div style={note}>
        Communication of the whole organization. When off, the inboxes, WhatsApp, WeCom and their settings are hidden
        for every user of the organization, and nothing that was set up is deleted. Each channel below can also be
        switched off on its own.
      </div>
      <div style={{ padding: '14px 20px 6px', borderBottom: line }}>
        <Row a={a} code="MAIL" />
      </div>
      <div style={{ padding: '14px 20px 6px', marginInlineStart: 16 }}>
        {['MAIL_P', 'MAIL_S', 'MAIL_W', 'MAIL_C'].map(c => (
          <Row key={c} a={a} code={c} />
        ))}
      </div>
    </>
  )
}

const CHANNELS = ['e-mail', 'whatsapp', 'wecom']
/** The settings of each channel: what a person has to connect there. WeCom only for portal administrators. */
type Channels = { email: ReactNode; whatsapp: ReactNode; wecom?: ReactNode }

function Communication({ a, channels }: { a: Switches; channels: Channels }) {
  const shown = [
    (a.on('MAIL_P') || a.on('MAIL_S')) && channels.email,
    a.on('MAIL_W') && channels.whatsapp,
    a.on('MAIL_C') && channels.wecom,
  ]
  if (!a.may && !shown.some(Boolean)) return null
  return (
    <SettingsCard id="mail" icon="mail-box" title="COMMUNICATION SETTINGS" holds={CHANNELS}>
      {a.may && <ChannelSwitches a={a} />}
      {a.unread && <NoAnswer why={a.unread} again={() => void a.load()} />}
      <SettingsGroups>
        {shown.map((channel, i) => (
          <Fragment key={CHANNELS[i]}>{channel}</Fragment>
        ))}
      </SettingsGroups>
    </SettingsCard>
  )
}

/** The only way to the page DOCUMENT SETTINGS, which has no line in the menu. `company` = the organization that the Portal Super
 *  Admin picked. The link is not there then: the page opens for the person's own organization. */
function Documents({ a, company }: { a: Switches; company?: string }) {
  return (
    <SettingsCard id="documents" icon="document-settings" title="DOCUMENT SETTINGS" inside>
      <div style={note}>
        Header, footer, stamp, signature and watermark for printed documents. When off, the DOCUMENT SETTINGS page is
        hidden for every user of the organization; saved settings are kept.
      </div>
      <div
        style={{
          ...{ padding: '14px 20px 6px', display: 'flex', alignItems: 'center' },
          ...{ justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
        }}
      >
        {a.may && <Row a={a} code="DOC" />}
        {a.on('DOC') && !company && (
          <Link href="/document-settings" style={btn}>
            OPEN DOCUMENT SETTINGS
          </Link>
        )}
      </div>
    </SettingsCard>
  )
}

/** The switches are only for the organization's Logistics Manager, and the Portal Super Admin for the `company` they picked. */
export function CommunicationSettings({ company, channels }: { company?: string; channels: Channels }) {
  const a = useSwitches(company)
  return (
    <>
      <Communication a={a} channels={channels} />
      {a.node}
    </>
  )
}

/** Stands in MY ACCOUNT SETTINGS, for everybody who may open the page. Only the same people have the switch. */
export function DocumentSettings({ company }: { company?: string }) {
  const a = useSwitches(company)
  if (a.unread) return <NoAnswer why={a.unread} again={() => void a.load()} />
  if (!a.get('DOC')) return null
  return (
    <>
      <Documents a={a} company={company} />
      {a.node}
    </>
  )
}
