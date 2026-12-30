'use client'
// The sites that still need a UN/LOCODE or a location (docs/adr/0072): own and external ones, for a portal admin all.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { sitePlaceSave, sitesWithoutPlace } from '@/shared/data/places'
import { recordOf, unread } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { CollapseCard } from '@/shared/ui/Collapse'
import { Btn, C, Drawer, Input, Td, Th, exo, useToast } from '@/shared/ui/kit'
import { SitePlace } from '@/shared/ui/SitePlace'

type Site = Record<'kind' | 'id' | 'organization' | 'site', string> &
  Record<'country' | 'city' | 'address' | 'owner', string | null>
type Answer = { total: number; rows: Site[] }
const SHOWN = 100

function ChoosePlace({ site, onClose, onSaved }: { site: Site; onClose: () => void; onSaved: () => void }) {
  const [place, setPlace] = useState('')
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const save = async () => {
    setBusy(true)
    const { error } = await sitePlaceSave(createClient(), { p_kind: site.kind, p_id: site.id, p_place: place })
    setBusy(false)
    if (error) setWhy(errorText(error))
    else onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      kicker={site.organization}
      title={site.site}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !place} onClick={save}>
            SAVE
          </Btn>
        </>
      }
    >
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginBottom: 12 }}>
        {[site.address, site.city, site.country].filter(Boolean).join(' · ')}
      </div>
      <SitePlace tenant={site.owner} country={site.country} value={place} onChange={setPlace} />
      {why && (
        <div role="alert" style={{ color: C.red, fontFamily: exo, fontSize: 13, marginTop: 10 }}>
          {why}
        </div>
      )}
    </Drawer>
  )
}

function SiteRows({ rows, choose }: { rows: Site[]; choose: (site: Site) => void }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <Th>ORGANIZATION</Th>
          <Th>SITE</Th>
          <Th>COUNTRY</Th>
          <Th>CITY</Th>
          <Th>ADDRESS</Th>
          <Th />
        </tr>
      </thead>
      <tbody>
        {rows.map(x => (
          <tr key={x.kind + x.id}>
            <Td>{x.organization}</Td>
            <Td>{x.site}</Td>
            <Td>{x.country}</Td>
            <Td>{x.city}</Td>
            <Td>{x.address}</Td>
            <Td>
              <Btn small variant="ghost" color={C.blue} onClick={() => choose(x)}>
                CHOOSE PLACE
              </Btn>
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function SitesWithoutPlace() {
  const db = useMemo(() => createClient(), [])
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Answer | null>(null)
  const [all, setAll] = useState(0)
  const [why, setWhy] = useState('')
  const [site, setSite] = useState<Site | null>(null)
  const { flash, node } = useToast()
  const load = useCallback(async () => {
    const answer = await sitesWithoutPlace(db, { p_q: q.trim(), p_limit: SHOWN })
    setWhy(unread(answer))
    const list = recordOf<Answer>(answer.data)
    if (!list) return
    setFound(list)
    if (!q.trim()) setAll(list.total)
  }, [db, q])
  useEffect(() => {
    const h = setTimeout(load, q ? 250 : 0)
    return () => clearTimeout(h)
  }, [load, q])
  // nothing to do: no card
  if (!all && !why) return node
  const rows = found?.rows || []
  return (
    <div style={{ padding: '12px 24px 0', flexShrink: 0 }}>
      {node}
      <CollapseCard
        id="sites-without-place"
        headerStyle={{ padding: '10px 14px' }}
        header={
          <span style={{ display: 'flex', gap: 8, fontFamily: exo, fontSize: 13, fontWeight: 600, color: C.text }}>
            <span>SITES WITHOUT A PLACE</span>
            <span style={{ color: C.amber }}>{all}</span>
          </span>
        }
      >
        <div style={{ padding: '0 14px 14px', maxHeight: '45vh', overflowY: 'auto' }}>
          <p style={{ fontFamily: exo, fontSize: 13, color: C.sec, margin: '0 0 10px' }}>
            Every site needs a UN/LOCODE or a location from LOCATIONS & SITES.
          </p>
          <Input value={q} placeholder="Search organization, site or city" onChange={e => setQ(e.target.value)} />
          {why && <div role="alert">{why}</div>}
          <SiteRows rows={rows} choose={setSite} />
          {found && found.total > rows.length && (
            <p style={{ fontFamily: exo, fontSize: 13, color: C.muted }}>
              Only the first 100 are shown. Search to find the others.
            </p>
          )}
        </div>
      </CollapseCard>
      {site && (
        <ChoosePlace
          key={site.id}
          site={site}
          onClose={() => setSite(null)}
          onSaved={() => {
            setSite(null)
            flash('Saved')
            load()
          }}
        />
      )}
    </div>
  )
}
