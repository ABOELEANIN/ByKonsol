'use client'
// DOCUMENT SETTINGS and MAIL settings cards (20 Dec 2026): company ON/OFF switches set by the Logistics Manager.
// MAIL is the master switch; Personal mailbox, Shared mailbox, WhatsApp and WeCom each have their own switch under it.
// Data: public.organization_module_settings (codes DOC, MAIL, MAIL_P, MAIL_S, MAIL_W, MAIL_C) via fn_features_get / fn_feature_save.
// A company with no saved choice keeps everything ON.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link, { useAddresses, useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { C, mono, useToast, Switch } from '@/shared/ui/kit'
import { COMPLIANCE_ICONS, LOGISTICS_ICON } from '@/shared/ui/iconMap'
import { iconNode } from '@/shared/ui/iconNode'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { unread } from '@/shared/lib/answers'
import { featureSave, featuresGet, modulesGet } from '../data/features'
import { offOf } from '../hooks/useModulesOff'

type Feat = { code: string; parent: string | null; saved: boolean; on: boolean }
type FeatMap = Record<string, boolean>

const NAMES: Record<string, string> = {
  DOC: 'DOCUMENT SETTINGS',
  MAIL: 'MAIL',
  MAIL_P: 'Personal mailbox',
  MAIL_S: 'Shared mailbox',
  MAIL_W: 'WhatsApp',
  MAIL_C: 'WeCom',
}

/** Which features are on for the signed-in company. Everything counts as ON until loaded. */
/** The enabled modules, kept on window so the badges survive a remount. */
type ModsWindow = Window & { __bykModsOn?: { code: string; name: string }[] }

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
  '/customs/claims?tab=REFUSED': ['FNL'],
  '/customs/claims?tab=TAD': ['TAD'],
  '/customs/claims?tab=DRAWBACK': ['DRW'],
  '/customs/claims?tab=MACHINERY': ['TMP'],
  '/customs/claims?tab=PROGRAMMES': ['EDF'],
  '/customs/claims?tab=FORECAST': ['EDF'],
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
/** Side menu: false when every module of the page is off for the person. */
export function moduleAllows(href: string, off: string[]): boolean {
  const page = href.split('?')[0]
  const customs = page.startsWith('/customs')
  const codes = PAGE_MODULES[href] || PAGE_MODULES[page] || (customs ? ['CST'] : [])
  return !codes.length || (!(customs && off.includes('CST')) && codes.some(c => !off.includes(c)))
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

// MODULE BADGES SPLIT (20 Dec 2026, owner): wherever the app shows the FOU/FIN/LOU/LIN badges (side menu,
// Settings > SYSTEM), show two labelled rows: LOGISTICS MODULES and COMPLIANCE MODULES (Customs + the
// compliance modules switched ON for the company). Since 30 Dec 2026 (owner) CST, the start of all compliance modules,
// stands on the line of its title and LOG on that of LOGISTICS MODULES. Finds the badge row by its texts, so it works on any layout.
const LOGI = ['FOU', 'FIN', 'LOU', 'LIN']
const LOG = { code: 'LOG', name: 'Logistics' }
const MOD_COLORS: Record<string, string> = {
  CST: '#0EA5E9',
  LCM: '#EAB308',
  EDF: '#14B8A6',
  QIZ: '#EC4899',
  COO: '#84CC16',
  DRW: '#F43F5E',
  TAD: '#8B5CF6',
  FZN: '#06B6D4',
  EZN: '#10B981',
  TMP: '#F59E0B',
  BWH: '#CA8A04',
  TRN: '#818CF8',
  EXF: '#0EA5E9',
  EXT: '#8B5CF6',
  REX: '#F97316',
  RIM: '#10B981',
  ICA: '#0EA5E9',
  IDA: '#0284C7',
}
/** The module's picture, where the badges beside it have pictures too (Settings > SYSTEM shows letters only). */
const moduleIcon = (code: string, beside: Element) => {
  const icon = code === LOG.code ? LOGISTICS_ICON : COMPLIANCE_ICONS[code]
  return icon && beside.querySelector('.byk-icon') ? [iconNode(icon, 18)] : []
}
const isBadgeRow = (el: Element) => {
  const kids = Array.from(el.children).filter(c => !(c as HTMLElement).dataset.bykMb)
  return (
    kids.length === 4 &&
    // four buttons are a choice (THE TRIGGER), not badges
    kids.every(
      (c, i) =>
        c.tagName !== 'BUTTON' &&
        !c.querySelector(':scope > :not(.byk-icon)') &&
        (c.textContent || '').trim() === LOGI[i],
    )
  )
}
const badgeTitle = (text: string) => {
  const d = document.createElement('span')
  d.dataset.bykMb = 'l'
  d.textContent = text
  // capitals by style: the translator may give the text back in small letters, as the registration form writes it
  d.style.cssText =
    "text-transform:uppercase;font-weight:700;letter-spacing:.02em;line-height:1.2;white-space:nowrap;min-width:0;font-family:'Poppins',sans-serif"
  return d
}
/** Both titles of a row in one size: 13 px, or smaller where the words of a language would not fit beside the badge. */
function fitTitles(row: HTMLElement) {
  const titles = Array.from(row.querySelectorAll<HTMLElement>('[data-byk-mb="l"]'))
  let size = 13
  do titles.forEach(t => (t.style.fontSize = size + 'px'))
  while (titles.some(t => t.scrollWidth > t.clientWidth) && (size -= 0.5) >= 9)
}
const fitAll = () => document.querySelectorAll<HTMLElement>('[data-byk-mb-done]').forEach(fitTitles)
/** The pages that the badges beside the titles open. */
const BADGE_PAGES: Record<string, string> = { LOG: '/shipments', CST: '/customs' }
/** LOG and CST are red with a thick outline, so that they stand out from the modules of their group (owner, 30 Dec 2026). */
const HEAD_LOOK: Partial<CSSStyleDeclaration> = {
  background: '#DC2626',
  color: '#FFFFFF',
  borderWidth: '2px',
  // darker than the red in a light theme, lighter in a dark one
  borderColor: 'color-mix(in srgb, #DC2626 45%, var(--byk-text))',
  fontWeight: '600',
}
type Opener = { may: string[]; go: (href: string) => void; to: (href: string) => string }
/** The badge of a module that a group starts from. It opens its page when that page is in the menu of the person. */
function headBadge(first: HTMLElement, m: Module, { may, go, to }: Opener) {
  const badge = badgeLike(first, m)
  Object.assign(badge.style, HEAD_LOOK)
  const href = BADGE_PAGES[m.code]
  if (!may.includes(href)) return badge
  const link = document.createElement('a')
  for (const a of Array.from(badge.attributes)) link.setAttribute(a.name, a.value)
  link.append(...Array.from(badge.childNodes))
  link.href = to(href)
  link.style.textDecoration = 'none'
  link.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return // a new tab or window
    e.preventDefault()
    go(href)
  })
  return link
}
/** The line above a group: its title, and the badge of the module that the group starts from. In the side menu the title
 *  stands where reading starts and the badge at the other end: right in English, left in Arabic (owner, 30 Dec 2026). */
function headLine(text: string, badge: HTMLElement | null, right: boolean) {
  const line = document.createElement('div')
  line.dataset.bykMb = 'h'
  line.style.cssText = `display:flex;align-items:center;gap:6px;flex-basis:100%;width:100%;margin:2px 0 0;justify-content:${right ? 'flex-end' : 'space-between'}`
  line.append(badgeTitle(text), ...(badge ? [badge] : []))
  return line
}
/** A faint background of the badge beside it means that badges have a coloured text, a strong one a coloured face. */
function isSolid(badge: Element) {
  const parts = /rgba?\(([^)]+)\)/.exec(getComputedStyle(badge).backgroundColor || '')?.[1].split(',')
  return !!parts && (parts.length < 4 || parseFloat(parts[3]) >= 0.5)
}
type Module = { code: string; name: string }
function badgeLike(first: HTMLElement, m: Module) {
  const b = first.cloneNode(true) as HTMLElement
  b.dataset.bykMb = 'b'
  // a copy of a badge that is hidden because its own module is off must show
  if (first.dataset.bykShown !== undefined) hideBadge(b, false)
  b.textContent = m.code
  b.title = m.name
  b.prepend(...moduleIcon(m.code, first))
  const col = MOD_COLORS[m.code] || '#94A3B8'
  if (isSolid(first)) {
    b.style.background = col
    b.style.borderColor = col
    b.style.color = '#04111A' // every colour of the list is light enough for dark letters, in both themes
  } else {
    // small letters: enough of the text colour for a clear contrast in a dark and in a light theme
    b.style.color = `color-mix(in srgb, ${col} 55%, var(--byk-text))`
    b.style.borderColor = col + '33'
    b.style.background = col + '10'
  }
  return b
}
function noneBadge() {
  const n = document.createElement('span')
  n.dataset.bykMb = 'n'
  n.textContent = '—'
  n.style.opacity = '.5'
  return n
}
function wrapRow(r: HTMLElement) {
  if (!getComputedStyle(r).display.includes('flex')) {
    r.style.display = 'flex'
    r.style.gap = r.style.gap || '6px'
  }
  r.style.flexWrap = 'wrap'
  r.style.rowGap = '4px'
}
/** Hides the badge of a module that is off for the person, and gives it back as it was when the module is on again. */
function hideBadge(badge: HTMLElement, hide: boolean) {
  if (hide === (badge.dataset.bykShown !== undefined)) return
  if (hide) {
    badge.dataset.bykShown = badge.style.display
    badge.style.display = 'none'
  } else {
    badge.style.display = badge.dataset.bykShown || ''
    delete badge.dataset.bykShown
  }
}
/** Draws a row again; the keyboard stays on the badge where it was. */
function keepFocus(row: HTMLElement, draw: () => void) {
  const at = document.activeElement
  const href = at && row.contains(at) ? at.getAttribute('href') : null
  draw()
  if (href) row.querySelector<HTMLElement>(`a[href="${href}"]`)?.focus()
}
/** Draws one badge row again, with the modules that are on. */
function splitRow(r: HTMLElement, on: Module[], off: string[], opener: Opener) {
  r.querySelectorAll(':scope > [data-byk-mb]').forEach(n => n.remove())
  const first = Array.from(r.children).find(c => (c.textContent || '').trim() === 'FOU') as HTMLElement
  wrapRow(r)
  for (const c of Array.from(r.children) as HTMLElement[]) hideBadge(c, off.includes((c.textContent || '').trim()))
  // In Settings (inside .byk-set2) the badges sit on the right like the other values; in the side menu they stay left.
  const right = !!r.closest('.byk-set2') || ['flex-end', 'end', 'right'].includes(getComputedStyle(r).justifyContent)
  if (right) {
    r.style.justifyContent = 'flex-end'
    r.style.marginLeft = 'auto'
  }
  const cst = on.find(m => m.code === 'CST')
  const others = on.filter(m => m !== cst).map(m => badgeLike(first, m))
  r.insertBefore(headLine('LOGISTICS MODULES', headBadge(first, LOG, opener), right), first)
  r.append(headLine('COMPLIANCE MODULES', cst ? headBadge(first, cst, opener) : null, right), ...others)
  if (!cst) r.append(noneBadge())
  fitTitles(r)
  // the translator writes the words of the language into the titles later
  const words = new MutationObserver(() => fitTitles(r))
  for (const t of r.querySelectorAll('[data-byk-mb="l"]')) {
    words.observe(t, { characterData: true, childList: true, subtree: true })
  }
}

/** @param may the pages in the menu of the person: LOG and CST open theirs only then */
export function useModuleBadgeSplit(may: string[] = []) {
  const router = useRouter()
  const { to } = useAddresses()
  const opener = useRef<Opener>({ may, go: router.push, to })
  opener.current = { may, go: router.push, to }
  useEffect(() => {
    let off = false
    let on: Module[] = []
    let gone: string[] = []
    const pages = Object.values(BADGE_PAGES)
    const apply = () => {
      const rows = Array.from(document.querySelectorAll<HTMLElement>('div,span,td')).filter(isBadgeRow)
      for (const r of rows) {
        if (r.dataset.bykMbDone === undefined && Date.now() - lastRead > 3000) read()
        const want =
          on.map(m => m.code).join(',') +
          '|' +
          gone.join(',') +
          '|' +
          opener.current.may
            .filter(p => pages.includes(p))
            .map(opener.current.to)
            .join()
        if (r.dataset.bykMbDone === want) continue
        keepFocus(r, () => splitRow(r, on, gone, opener.current))
        r.dataset.bykMbDone = want
      }
    }
    // Module state is shared by every copy of the hook; it is read again whenever a new badge row
    // appears (page change), on byk-modules-changed, and retried if the call fails (e.g. session not ready yet).
    let tries = 0,
      lastRead = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    const again = () => {
      if (!off && tries++ < 6) retry = setTimeout(read, 1500)
    }
    const read = () => {
      lastRead = Date.now()
      modulesGet(createClient()).then(
        ({ data, error }) => {
          if (off) return
          if (error || !data || !Array.isArray(data.modules)) {
            console.log('byk-badges read failed', error?.message || 'no data')
            again()
            return
          }
          tries = 0
          gone = offOf(data)
          const mods = (data.modules as { code: string; name: string; enabled: boolean }[]).filter(
            m => !gone.includes(m.code),
          )
          const cst = mods.find(m => m.code === 'CST' && m.enabled)
          on = cst ? [cst, ...mods.filter(m => m.code !== 'CST' && m.enabled)] : []
          ;(window as ModsWindow).__bykModsOn = on
          console.log('byk-badges', on.map(m => m.code).join(',') || 'none on')
          document.querySelectorAll('[data-byk-mb-done]').forEach(n => ((n as HTMLElement).dataset.bykMbDone = '-'))
          apply()
        },
        e => {
          console.log('byk-badges read error', String(e))
          again()
        },
      )
    }
    const w = window as ModsWindow
    if (w.__bykModsOn) on = w.__bykModsOn
    read()
    let t: ReturnType<typeof setTimeout> | null = null
    window.addEventListener('byk-badge-pages', apply)
    const mo = new MutationObserver(() => {
      if (t) return
      t = setTimeout(() => {
        t = null
        apply()
      }, 250)
    })
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('byk-modules-changed', read)
    document.fonts?.addEventListener('loadingdone', fitAll)
    return () => {
      off = true
      document.fonts?.removeEventListener('loadingdone', fitAll)
      if (t) clearTimeout(t)
      clearTimeout(retry)
      mo.disconnect()
      window.removeEventListener('byk-badge-pages', apply)
      window.removeEventListener('byk-modules-changed', read)
    }
  }, [])
  const known = may.join()
  useEffect(() => void window.dispatchEvent(new Event('byk-badge-pages')), [known])
}
