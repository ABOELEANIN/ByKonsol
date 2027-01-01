'use client'
// What the menu and the pages need to know of the switches of an organization, and the badges of its modules. The cards that
// set the switches are in FeatureSettings.tsx, so that only the settings load them.
import { useEffect, useRef, useState } from 'react'
import { useAddresses, useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { needsCustoms } from '@/shared/lib/moduleGroups'
import { C, mono } from '@/shared/ui/kit'
import { featuresGet } from '../data/features'
import type { Opener } from '../lib/moduleBadges'

export type Feat = { code: string; parent: string | null; saved: boolean; on: boolean }
type FeatMap = Record<string, boolean>

export const NAMES: Record<string, string> = {
  DOC: 'DOCUMENT SETTINGS',
  MAIL: 'COMMUNICATION',
  MAIL_P: 'Personal mailbox',
  MAIL_S: 'Shared mailbox',
  MAIL_W: 'WhatsApp',
  MAIL_C: 'WeCom',
}

/** Which features are on for the signed-in company. Everything counts as ON until loaded. */

export function useFeatures(): FeatMap {
  const [map, setMap] = useState<FeatMap>({})
  useEffect(() => {
    let off = false
    const read = () =>
      featuresGet(createClient()).then(({ data }) => {
        if (off || !data) return
        const m: FeatMap = {}
        for (const f of (data.features || []) as Feat[]) m[f.code] = !!f.on
        setMap(m)
      })
    read()
    window.addEventListener('byk-features-changed', read)
    return () => {
      off = true
      window.removeEventListener('byk-features-changed', read)
    }
  }, [])
  return map
}

/** The switch that governs a menu link or page, by its address. */
function featureForHref(href: string): string | null {
  const p = (href || '').split('?')[0]
  const has = (b: string) => p === b || p.startsWith(b + '/')
  if (has('/document-settings')) return 'DOC'
  if (has('/inbox/personal')) return 'MAIL_P'
  if (has('/inbox/shared')) return 'MAIL_S'
  if (has('/whatsapp')) return 'MAIL_W'
  if (has('/wecom')) return 'MAIL_C'
  if (has('/inbox')) return 'MAIL'
  return null
}

/** Sidebar: false when the link's feature is switched off. */
export function featureAllows(href: string, map: FeatMap): boolean {
  const f = featureForHref(href)
  return !f || map[f] !== false
}

/** The modules a page, or one part of it, belongs to. */
const PAGE_MODULES: Record<string, string[]> = {
  '/shipments?module=FIN': ['FIN'],
  '/shipments?module=FOU': ['FOU'],
  '/shipments?module=LIN': ['LIN'],
  '/shipments?module=LOU': ['LOU'],
  '/customs/claims': ['CST', 'EDF'],
  '/customs/claims?tab=REFUSED': ['FNL'],
  '/customs/claims?tab=TAD': ['TAD'],
  '/customs/claims?tab=DRAWBACK': ['DRW'],
  '/customs/claims?tab=MACHINERY': ['TMP'],
  '/customs/claims?tab=PROGRAMMES': ['EDF'],
  '/customs/claims?tab=FORECAST': ['EDF'],
  // export support waits for an exception there
  '/customs/settlements': ['CST', 'EDF'],
  '/customs/custody': ['CST', 'COO', 'EDF'],
  '/customs/zones': ['FZN'],
  '/customs/economic-zones': ['EZN'],
  '/customs/warehouses': ['BWH'],
  '/customs/transit': ['TRN'],
  '/customs/exports': ['EXF'],
  '/customs/temporary-exports': ['EXT'],
  '/customs/re-exports': ['REX'],
  '/customs/re-imports': ['RIM'],
  '/customs/ica': ['ICA'],
  '/customs/ida': ['IDA'],
  '/customs/yearly': ['ICA', 'CST'],
  '/customs/origin': ['COO'],
  '/customs/qiz': ['QIZ'],
  '/customs/landed-cost': ['LCM'],
  '/customs/cost-adjustments': ['LCM'],
  '/customs/books': ['LCM'],
  '/customs/jobs': ['ICA', 'LCM', 'CST'],
  // goods are unloaded and loaded there only when they come from or go to a place at home
  '/warehouse': ['LIN', 'LOU'],
}
/** Side menu: false when every module of the page is off for the person. The modules of the group CST work only with Customs;
 *  those of compliance and finance also without it (docs/adr/0127). */
export function moduleAllows(href: string, off: string[]): boolean {
  const page = href.split('?')[0]
  const codes = PAGE_MODULES[href] || PAGE_MODULES[page] || (page.startsWith('/customs') ? ['CST'] : [])
  return !codes.length || codes.some(c => !off.includes(c) && !(needsCustoms(c) && off.includes('CST')))
}

/** Page guard used by the layout files of the governed pages. */
export function FeatureGate({ code, children }: { code: string; children: React.ReactNode }) {
  const map = useFeatures()
  if (map[code] === false) {
    return (
      <div style={{ padding: '48px 32px', fontFamily: "'Poppins',sans-serif", fontSize: 14, color: 'var(--byk-sub)' }}>
        <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginBottom: 8 }}>
          {NAMES[code] || code}: OFF
        </div>
        This is switched off for your organization. The Logistics Manager can switch it on in Settings.
      </div>
    )
  }
  return <>{children}</>
}

/** @param may the pages in the menu of the person: the badges of the groups open theirs only then */
export function useModuleBadgeSplit(may: string[] = []) {
  const router = useRouter()
  const { to } = useAddresses()
  const opener = useRef<Opener>({ may, go: router.push, to })
  opener.current = { may, go: router.push, to }
  useEffect(() => {
    let stop: (() => void) | undefined
    let gone = false
    // the drawing is fetched apart from the menu: every page carries the menu, and the badges need an answer of the server anyway
    void import('../lib/moduleBadges').then(m => {
      if (!gone) stop = m.watchBadges(opener)
    })
    return () => {
      gone = true
      stop?.()
    }
  }, [])
  const known = may.join()
  useEffect(() => void window.dispatchEvent(new Event('byk-badge-pages')), [known])
}
