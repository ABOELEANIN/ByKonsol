'use client'
import { useEffect, useMemo, useState } from 'react'
import { renderSVG } from 'uqr'
import { createClient } from '@/infra/supabase/client'
import { rowsOf } from '@/shared/lib/answers'
import { C, Panel, exo } from '@/shared/ui/kit'
import { myWecomAccounts } from '../../data/wecom'
import { Copyable } from '../Copyable'

type Account = { id: string; name: string; link_url: string | null }

/** The link and the QR code that people scan in WeChat to write to the organization */
export function MyLink() {
  const supabase = useMemo(() => createClient(), [])
  const [accounts, setAccounts] = useState<Account[] | null>(null)
  useEffect(() => {
    myWecomAccounts(supabase).then(({ data, error }) => {
      if (!error) setAccounts(rowsOf<Account>(data))
    })
  }, [supabase])
  if (!accounts) return null
  const withLink = accounts.flatMap(a => (a.link_url ? [{ ...a, link: a.link_url }] : []))
  return (
    <Panel title="YOUR WECHAT LINK">
      <div style={{ padding: '12px 16px 16px', fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.7 }}>
        {withLink.length ? (
          <div>
            People open this link or scan the code with WeChat and write to you. They always write first. After each of
            their messages you can answer 5 times within 48 hours.
          </div>
        ) : (
          <div style={{ color: C.amber }}>
            Your organization has no WeCom account yet. The Portal Super Admin connects one in WECOM SETTINGS.
          </div>
        )}
        {withLink.map(a => (
          <div key={a.id} style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
            <img
              src={`data:image/svg+xml,${encodeURIComponent(renderSVG(a.link))}`}
              alt="QR code for WeChat"
              width={140}
              height={140}
              style={{ background: '#fff', borderRadius: 6 }}
            />
            <div style={{ flex: 1, minWidth: 220 }}>
              <div className="notranslate" style={{ color: C.text, marginBottom: 6 }}>
                {a.name}
              </div>
              <Copyable label="LINK" value={a.link} />
            </div>
          </div>
        ))}
      </div>
    </Panel>
  )
}
