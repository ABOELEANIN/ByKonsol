// Draws the badges of the modules under the titles of their groups. Fetched by useModuleBadgeSplit when the menu is there.
import { createClient } from '@/infra/supabase/client'
import { inGroups, MODULE_GROUPS, needsCustoms } from '@/shared/lib/moduleGroups'
import { COMPLIANCE_ICONS, GROUP_BADGES } from '@/shared/ui/iconMap'
import { iconNode } from '@/shared/ui/iconNode'
import { modulesGet } from '../data/features'
import { offOf } from '../hooks/useModulesOff'

/** The enabled modules, kept on window so the badges survive a remount. */
type ModsWindow = Window & { __bykModsOn?: { code: string; name: string }[] }

// MODULE BADGES SPLIT (20 Dec 2026, owner): wherever the app shows the FOU/FIN/LOU/LIN badges (side menu,
// Settings > SYSTEM), show labelled rows. Since 1 Jan 2027 (owner, docs/adr/0120) there are four: LOGISTICS, CUSTOMS,
// COMPLIANCE and FINANCE MODULES, with the modules that are on. The badge of the group (LOG, CST, CMP, FNC) stands on the line
// of its title. Finds the badge row by its texts, so it works on any layout.
const LOGI = ['FOU', 'FIN', 'LOU', 'LIN']
const [LOG, CUSTOMS] = MODULE_GROUPS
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
  const icon = GROUP_BADGES[code] ?? COMPLIANCE_ICONS[code]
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
/** The pages that the badges beside the titles open: the first one that is in the menu of the person. */
const BADGE_PAGES: Record<string, string[]> = {
  ...{ LOG: ['/shipments'], CST: ['/customs'] },
  // without Customs their own pages come first (docs/adr/0127)
  CMP: ['/customs/compliance', '/customs/ida', '/customs/ica', '/customs/qiz', '/customs/origin'],
  FNC: ['/customs/finance', '/customs/landed-cost', '/customs/claims'],
}
/** The badges of the groups are red with a thick outline, so that they stand out from the modules of their group (owner, 30 Dec 2026). */
const HEAD_LOOK: Partial<CSSStyleDeclaration> = {
  background: '#DC2626',
  color: '#FFFFFF',
  borderWidth: '2px',
  // darker than the red in a light theme, lighter in a dark one
  borderColor: 'color-mix(in srgb, #DC2626 45%, var(--byk-text))',
  fontWeight: '600',
}
export type Opener = { may: string[]; go: (href: string) => void; to: (href: string) => string }
/** The badge of a module that a group starts from. It opens its page when that page is in the menu of the person. */
function headBadge(first: HTMLElement, m: Module, { may, go, to }: Opener) {
  const badge = badgeLike(first, m)
  Object.assign(badge.style, HEAD_LOOK)
  const href = BADGE_PAGES[m.code].find(p => may.includes(p))
  if (!href) return badge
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
  r.insertBefore(headLine(LOG.title, headBadge(first, LOG, opener), right), first)
  for (const { group, rows } of inGroups(on)) {
    const own = rows.filter(m => m.code !== group.code).map(m => badgeLike(first, m))
    r.append(headLine(group.title, headBadge(first, group, opener), right), ...own)
  }
  if (!on.length) r.append(headLine(CUSTOMS.title, null, right), noneBadge())
  fitTitles(r)
  // the translator writes the words of the language into the titles later
  const words = new MutationObserver(() => fitTitles(r))
  for (const t of r.querySelectorAll('[data-byk-mb="l"]')) {
    words.observe(t, { characterData: true, childList: true, subtree: true })
  }
}

/** Draws every badge row and keeps it right; gives back what stops it. */
export function watchBadges(opener: { current: Opener }) {
  let off = false
  let on: Module[] = []
  let gone: string[] = []
  const pages = Object.values(BADGE_PAGES).flat()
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
        const customs = !gone.includes('CST')
        on = (data.modules as Module[]).filter(m => !gone.includes(m.code) && (customs || !needsCustoms(m.code)))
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
  window.addEventListener('byk-badges-shown', fitAll) // a closed block has no width to fit the titles to
  return () => {
    off = true
    document.fonts?.removeEventListener('loadingdone', fitAll)
    window.removeEventListener('byk-badges-shown', fitAll)
    if (t) clearTimeout(t)
    clearTimeout(retry)
    mo.disconnect()
    window.removeEventListener('byk-badge-pages', apply)
    window.removeEventListener('byk-modules-changed', read)
  }
}
