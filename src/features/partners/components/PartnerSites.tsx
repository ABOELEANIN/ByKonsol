'use client'

import { useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { Btn, C, Badge, Field, Input } from '@/shared/ui/kit'
import { SitePlace } from '@/shared/ui/SitePlace'
import { pv2SaveSite, pv2DeleteSite } from '../data/partners'
import { Section, line, meta } from './partnersShared'
import type { Detail } from './partnersShared'
import type { PartnerModel } from './usePartner'

type Site = Partial<Detail['sites'][number]> & { city_name?: string }
/** A site needs a name and a place (docs/adr/0071) */
const ready = (site: Site) => !!site.name?.trim() && !!site.place
type FormProps = {
  site: Site
  tenant: string
  setSite: (site: Site | null) => void
  busy: boolean
  saveSite: () => void
}
function SiteForm({ site, tenant, setSite, busy, saveSite }: FormProps) {
  const t = useT()
  return (
    <div
      style={{
        border: `1px solid ${C.border}`,
        borderRadius: 8,
        padding: 12,
        marginBottom: 10,
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 10,
      }}
    >
      <Field label={t('Site name')} required>
        <Input value={site.name || ''} onChange={e => setSite({ ...site, name: e.target.value })} />
      </Field>
      <Field label={t('Site type')}>
        <Input
          value={site.site_type || ''}
          placeholder="HQ, WHS, BRN…"
          onChange={e => setSite({ ...site, site_type: e.target.value.toUpperCase() })}
        />
      </Field>
      <Field label={t('Country')}>
        <Input
          value={site.country_code || ''}
          maxLength={2}
          onChange={e => setSite({ ...site, country_code: e.target.value.toUpperCase() })}
        />
      </Field>
      <Field label={t('City')}>
        <Input
          value={site.city_name ?? site.city ?? ''}
          onChange={e => setSite({ ...site, city_name: e.target.value })}
        />
      </Field>
      <div style={{ gridColumn: '1 / -1' }}>
        <Field label={t('Place')} required>
          <SitePlace
            tenant={tenant}
            country={site.country_code}
            value={site.place || ''}
            name={site.place_name}
            onChange={place => setSite({ ...site, place })}
          />
        </Field>
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <Field label={t('Address')}>
          <Input value={site.address || ''} onChange={e => setSite({ ...site, address: e.target.value })} />
        </Field>
      </div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: C.sec }}>
        <input type="checkbox" checked={!!site.is_hq} onChange={e => setSite({ ...site, is_hq: e.target.checked })} />
        {t('Head office')}
      </label>
      <span style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        <Btn small variant="ghost" color={C.sec} onClick={() => setSite(null)}>
          {t('Cancel')}
        </Btn>
        <Btn small disabled={busy || !ready(site)} onClick={saveSite}>
          {t('Save')}
        </Btn>
      </span>
    </div>
  )
}

function SiteText({ s, country }: { s: Detail['sites'][number]; country: string }) {
  const t = useT()
  return (
    <div>
      <div style={{ color: C.text, fontSize: 13, fontWeight: 600 }}>
        {s.name} {s.is_hq && <Badge color={C.blue}>{t('Head office')}</Badge>}
      </div>
      <div style={meta}>
        {[s.site_type, s.city, country].filter(Boolean).join(' · ')}
        {s.address ? ` · ${s.address}` : ''}
      </div>
      <div style={meta}>{s.place_name || t('NO PLACE YET')}</div>
    </div>
  )
}

const savedSite = (rel_id: string, site: Site) => ({
  ...{ rel_id, id: site.id, name: site.name, site_type: site.site_type, country: site.country_code },
  ...{ city: site.city_name ?? site.city, address: site.address, place: site.place, is_hq: !!site.is_hq },
})

/** Its sites. */
export function PartnerSites({ m }: { m: PartnerModel }) {
  const t = useT()
  const { d, busy, run, supabase, cname, flash, setConfirm } = m
  const [site, setSite] = useState<Site | null>(null)
  const rel = d.relationship
  const saveSite = async () => {
    if (!site || !ready(site)) return
    let cityFound = true
    const okd = await run(async () => {
      const res = await pv2SaveSite(supabase, { p: savedSite(rel.id, site) })
      cityFound = (res.data as { city_found: boolean } | null)?.city_found ?? true
      return res
    })
    if (!okd) return
    setSite(null)
    if (!cityFound) flash(t('This city is not in the city list, so it was not saved'), false)
  }
  return (
    <Section
      title={`${t('Sites')} · ${d.sites.length}`}
      right={
        d.can_edit_org && !site ? (
          <Btn small variant="ghost" color={C.blue} onClick={() => setSite({ country_code: d.org.country_code || '' })}>
            + {t('Add site')}
          </Btn>
        ) : undefined
      }
    >
      {site && <SiteForm {...{ site, setSite, busy, saveSite }} tenant={rel.tenant_id} />}
      {d.sites.map(s => (
        <div key={s.id} style={line}>
          <SiteText s={s} country={cname(s.country_code)} />
          {d.can_edit_org && (
            <span style={{ display: 'flex', gap: 4 }}>
              <Btn small variant="ghost" color={C.sec} onClick={() => setSite({ ...s })}>
                {t('Edit')}
              </Btn>
              <Btn
                small
                variant="ghost"
                color={C.red}
                onClick={() =>
                  setConfirm({
                    msg: t('Delete this site?'),
                    run: async () => {
                      await run(() => pv2DeleteSite(supabase, { p_rel: rel.id, p_site: s.id }))
                    },
                  })
                }
              >
                {t('Delete')}
              </Btn>
            </span>
          )}
        </div>
      ))}
    </Section>
  )
}
