'use client'
// DOCUMENT SETTINGS and MAIL settings cards (20 Dec 2026): company ON/OFF switches set by the Logistics Manager.
// MAIL is the master switch; Personal mailbox, Shared mailbox and WhatsApp each have their own switch under it.
// Data: public.company_module_settings (codes DOC, MAIL, MAIL_P, MAIL_S, MAIL_W) via fn_features_get / fn_feature_save.
// A company with no saved choice keeps everything ON.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { C, mono, useToast } from '@/components/ui/kit'

type Feat = { code: string; parent: string | null; saved: boolean; on: boolean }
type FeatMap = Record<string, boolean>

const NAMES: Record<string, string> = {
  DOC: 'DOCUMENT SETTINGS',
  MAIL: 'MAIL',
  MAIL_P: 'Personal mailbox',
  MAIL_S: 'Shared mailbox',
  MAIL_W: 'WhatsApp',
}

/** Which features are on for the signed-in company. Everything counts as ON until loaded. */
export function useFeatures(): FeatMap {
  const [map, setMap] = useState<FeatMap>({})
  useEffect(() => {
    let off = false
    const read = () =>
      createClient()
        .rpc('fn_features_get', { p_company: null })
        .then(({ data }) => {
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
  if (has('/inbox') || has('/email-setup')) return 'MAIL'
  return null
}

/** Sidebar: false when the link's feature is switched off. */
export function featureAllows(href: string, map: FeatMap): boolean {
  const f = featureForHref(href)
  return !f || map[f] !== false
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
        This is switched off for your company. The Logistics Manager can switch it on in Settings.
      </div>
    )
  }
  return <>{children}</>
}

function Switch({
  on,
  onClick,
  label,
  disabled,
}: {
  on: boolean
  onClick: () => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={e => {
        e.stopPropagation()
        onClick()
      }}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        background: 'none',
        border: 'none',
        padding: 0,
        cursor: disabled ? 'not-allowed' : 'pointer',
        flexShrink: 0,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <span
        style={{
          position: 'relative',
          width: 40,
          height: 22,
          borderRadius: 11,
          background: on ? C.blue : 'var(--byk-border, rgba(255,255,255,0.15))',
          transition: 'background .15s',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: on ? 21 : 3,
            width: 16,
            height: 16,
            borderRadius: 8,
            background: '#fff',
            transition: 'left .15s',
          }}
        />
      </span>
      <span style={{ fontFamily: mono, fontSize: 11, color: on ? C.blue : C.faint, minWidth: 28 }}>
        {on ? 'ON' : 'OFF'}
      </span>
    </button>
  )
}

/** Settings page: DOCUMENT SETTINGS card + MAIL card. Only the company's Logistics Manager sees them. */
export default function FeatureSettings() {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [feats, setFeats] = useState<Feat[] | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState('')
  useEffect(() => {
    supabase.rpc('fn_features_get', { p_company: null }).then(({ data }) => {
      if (!data) return
      setFeats(data.features || [])
      setCanEdit(!!data.can_edit)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!canEdit || !feats) return null
  const get = (c: string) => feats.find(f => f.code === c)
  const mailOn = !!get('MAIL')?.saved
  async function flip(f: Feat) {
    if (f.parent === 'MAIL' && !mailOn) {
      flash('Switch on Mail first: personal, shared and WhatsApp are part of it', false)
      return
    }
    setBusy(f.code)
    const { data, error } = await supabase.rpc('fn_feature_save', { p_code: f.code, p_on: !f.saved })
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
  const card: React.CSSProperties = {
    marginBottom: 24,
    background: 'var(--byk-surface)',
    border: '1px solid var(--byk-border)',
    borderRadius: 10,
    overflow: 'hidden',
  }
  const cardHeader: React.CSSProperties = {
    padding: '12px 20px',
    background: 'var(--byk-bg)',
    borderBottom: '1px solid var(--byk-border)',
    fontFamily: pop,
    fontWeight: 700,
    fontSize: 13,
    color: 'var(--byk-sub)',
    letterSpacing: '0.03em',
  }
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
        <Switch on={f.saved} onClick={() => flip(f)} label={NAMES[f.code]} disabled={busy !== '' || dim} />
        <span style={{ fontFamily: pop, fontSize: 13, color: dim ? 'var(--byk-dim)' : 'var(--byk-text)' }}>
          {NAMES[f.code]}
        </span>
      </div>
    )
  }
  const doc = get('DOC')
  return (
    <div style={{ display: 'contents' }}>
      <div style={card}>
        <div style={cardHeader}>DOCUMENT SETTINGS</div>
        <div style={note}>
          Header, footer, stamp, signature and watermark for printed documents. When off, the DOCUMENT SETTINGS page is
          hidden for every user of the company; saved settings are kept.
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
          {doc?.saved && (
            <Link href="/document-settings" style={{ ...btn, marginBottom: 10 }}>
              OPEN DOCUMENT SETTINGS
            </Link>
          )}
        </div>
      </div>
      <div style={card}>
        <div style={cardHeader}>MAIL</div>
        <div style={note}>
          Mail for the whole company. When off, e-mail setup, the inboxes and WhatsApp are hidden for every user of the
          company. Each channel below can also be switched off on its own.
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
          {mailOn && (
            <Link href="/email-setup" style={{ ...btn, marginBottom: 10 }}>
              OPEN EMAIL SETUP
            </Link>
          )}
        </div>
        <div style={{ padding: '14px 20px 6px', marginLeft: 16 }}>
          {['MAIL_P', 'MAIL_S', 'MAIL_W'].map(c => row(get(c)))}
        </div>
        {node}
      </div>
    </div>
  )
}

// MODULE BADGES SPLIT (20 Dec 2026, owner): wherever the app shows the FOU/FIN/LOU/LIN badges (side menu,
// Settings > SYSTEM), show two labelled rows: LOGISTICS MODULES and COMPLIANCE MODULES (Customs + the
// compliance modules switched ON for the company). Finds the badge row by its texts, so it works on any layout.
const LOGI = ['FOU', 'FIN', 'LOU', 'LIN']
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
}
export function useModuleBadgeSplit() {
  useEffect(() => {
    let off = false
    let on: { code: string; name: string }[] = []
    const isRow = (el: Element) => {
      const kids = Array.from(el.children).filter(c => !(c as HTMLElement).dataset.bykMb)
      return (
        kids.length === 4 && kids.every((c, i) => c.children.length === 0 && (c.textContent || '').trim() === LOGI[i])
      )
    }
    const label = (text: string) => {
      const d = document.createElement('div')
      d.dataset.bykMb = 'l'
      d.textContent = text
      d.style.cssText =
        "flex-basis:100%;width:100%;font-size:10px;letter-spacing:.08em;font-weight:600;opacity:.65;margin:2px 0 0;font-family:'Poppins',sans-serif"
      return d
    }
    const apply = () => {
      const rows = Array.from(document.querySelectorAll('div,span,td')).filter(isRow)
      for (const row of rows) {
        const r = row as HTMLElement
        if (r.dataset.bykMbDone === undefined && Date.now() - lastRead > 3000) read()
        const want = on.map(m => m.code).join(',')
        if (r.dataset.bykMbDone === want) continue
        r.querySelectorAll(':scope > [data-byk-mb]').forEach(n => n.remove())
        const first = Array.from(r.children).find(c => (c.textContent || '').trim() === 'FOU') as HTMLElement
        if (getComputedStyle(r).display.includes('flex')) r.style.flexWrap = 'wrap'
        else {
          r.style.display = 'flex'
          r.style.flexWrap = 'wrap'
          r.style.gap = r.style.gap || '6px'
        }
        r.style.rowGap = '4px'
        // In Settings (inside .byk-set2) the badges sit on the right like the other values; in the side menu they stay left.
        const right =
          !!r.closest('.byk-set2') || ['flex-end', 'end', 'right'].includes(getComputedStyle(r).justifyContent)
        const l1 = label('LOGISTICS MODULES')
        const l2 = label('COMPLIANCE MODULES')
        if (right) {
          r.style.justifyContent = 'flex-end'
          r.style.marginLeft = 'auto'
          l1.style.textAlign = 'end'
          l2.style.textAlign = 'end'
        }
        r.insertBefore(l1, first)
        r.appendChild(l2)
        if (!on.length) {
          const n = document.createElement('span')
          n.dataset.bykMb = 'n'
          n.textContent = '—'
          n.style.opacity = '.5'
          r.appendChild(n)
        }
        for (const m of on) {
          const b = first.cloneNode(true) as HTMLElement
          b.dataset.bykMb = 'b'
          b.textContent = m.code
          b.title = m.name
          const col = MOD_COLORS[m.code] || '#64748B'
          const bg = getComputedStyle(first).backgroundColor
          const pm = /rgba?\(([^)]+)\)/.exec(bg || '')
          const parts = pm ? pm[1].split(',') : []
          const solid = !!pm && (parts.length < 4 || parseFloat(parts[3]) >= 0.5)
          if (solid) {
            b.style.background = col
            b.style.borderColor = col
          } else {
            b.style.color = col
            b.style.borderColor = col + '33'
            b.style.background = col + '10'
          }
          r.appendChild(b)
        }
        r.dataset.bykMbDone = want
      }
    }
    // Module state is shared by every copy of the hook; it is read again whenever a new badge row
    // appears (page change), on byk-modules-changed, and retried if the call fails (e.g. session not ready yet).
    let tries = 0,
      lastRead = 0
    const read = () => {
      lastRead = Date.now()
      createClient()
        .rpc('fn_modules_get', { p_company: null })
        .then(
          ({ data, error }: any) => {
            if (error || !data || !Array.isArray(data.modules)) {
              console.log('byk-badges read failed', error?.message || 'no data')
              if (!off && tries++ < 6) setTimeout(read, 1500)
              return
            }
            tries = 0
            const mods = data.modules as { code: string; name: string; enabled: boolean }[]
            const cst = mods.find(m => m.code === 'CST' && m.enabled)
            on = cst ? [cst, ...mods.filter(m => m.code !== 'CST' && m.enabled)] : []
            ;(window as any).__bykModsOn = on
            console.log('byk-badges', on.map(m => m.code).join(',') || 'none on')
            document.querySelectorAll('[data-byk-mb-done]').forEach(n => ((n as HTMLElement).dataset.bykMbDone = '-'))
            apply()
          },
          (e: any) => {
            console.log('byk-badges read error', String(e))
            if (!off && tries++ < 6) setTimeout(read, 1500)
          },
        )
    }
    if ((window as any).__bykModsOn) on = (window as any).__bykModsOn
    read()
    let t: any = null
    const mo = new MutationObserver(() => {
      if (t) return
      t = setTimeout(() => {
        t = null
        apply()
      }, 250)
    })
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('byk-modules-changed', read)
    return () => {
      off = true
      mo.disconnect()
      window.removeEventListener('byk-modules-changed', read)
    }
  }, [])
}

// ---------- APPEARANCE (20 Dec 2026) ----------
// Settings > APPEARANCE: theme (dark / light / follow device), accent colour, text size and font.
// Saved in this browser (localStorage 'byk-appearance'), applied on every page by the side menu.
// The app's colours are mostly hard-coded in inline styles, so the accent is applied by rewriting
// the three brand colours (sky, indigo, violet) in style / fill / stroke attributes as they appear.
// Nothing here calls .click(): the app's automation check would sign the user out.
type Ap = { theme?: 'dark' | 'light' | 'system'; accent?: string; size?: number; font?: string }
const AP_KEY = 'byk-appearance'
const AP_ORIG: [number, number, number][] = [
  [56, 189, 248],
  [99, 102, 241],
  [168, 85, 247],
]
const AP_ACCENTS: Record<string, string[]> = {
  ocean: ['#38bdf8', '#6366f1', '#a855f7'],
  emerald: ['#34d399', '#10b981', '#14b8a6'],
  sunset: ['#fb923c', '#f43f5e', '#e11d48'],
  rose: ['#f472b6', '#ec4899', '#c026d3'],
  gold: ['#fbbf24', '#f59e0b', '#ea580c'],
  steel: ['#cbd5e1', '#94a3b8', '#64748b'],
}
const AP_FONTS: Record<string, [string, string]> = {
  poppins: ['POPPINS', '"Poppins",sans-serif'],
  system: ['SYSTEM', 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif'],
  arial: ['ARIAL', 'Arial,Helvetica,sans-serif'],
  georgia: ['GEORGIA', 'Georgia,"Times New Roman",serif'],
}
const AP_SIZES: [number, string][] = [
  [90, 'SMALL'],
  [100, 'NORMAL'],
  [112, 'LARGE'],
  [125, 'EXTRA LARGE'],
]
const apHex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const apGet = (): Ap => {
  try {
    return JSON.parse(localStorage.getItem(AP_KEY) || '{}') || {}
  } catch {
    return {}
  }
}
const apSet = (a: Ap) => {
  try {
    localStorage.setItem(AP_KEY, JSON.stringify(a))
  } catch {}
}
const apResolve = (t?: string) =>
  t === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : t

/** Applies the saved appearance on every page and builds the controls inside Settings > APPEARANCE. */
export function useAppearance() {
  useEffect(() => {
    const html = document.documentElement
    let ap = apGet()
    let selfTheme = false
    // 1) Theme
    const setTheme = (t: string) => {
      if (html.getAttribute('data-theme') === t) return false
      selfTheme = true
      html.setAttribute('data-theme', t)
      try {
        localStorage.setItem('byk-theme', t)
      } catch {}
      setTimeout(() => {
        selfTheme = false
      }, 0)
      return true
    }
    const want = apResolve(ap.theme)
    // reload once so the side menu button shows the right state (guarded against loops)
    if (want && setTheme(want)) {
      const last = +(sessionStorage.getItem('byk-ap-rl') || 0)
      if (Date.now() - last > 10000) {
        sessionStorage.setItem('byk-ap-rl', String(Date.now()))
        location.reload()
        return
      }
    }
    const mq = matchMedia('(prefers-color-scheme: light)')
    const onMq = () => {
      if (apGet().theme === 'system' && setTheme(apResolve('system')!)) location.reload()
    }
    mq.addEventListener('change', onMq)
    // the side menu LIGHT / DARK button: a manual flip becomes the saved choice
    const tmo = new MutationObserver(() => {
      if (selfTheme) return
      const t = html.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
      const a = apGet()
      if (a.theme && apResolve(a.theme) !== t) {
        a.theme = t as any
        apSet(a)
        ap = a
        paint()
      }
    })
    tmo.observe(html, { attributes: true, attributeFilter: ['data-theme'] })
    // 2) Font + text size (page area only; maps keep 100 %)
    let st = document.getElementById('byk-ap-css') as HTMLStyleElement | null
    if (!st) {
      st = document.createElement('style')
      st.id = 'byk-ap-css'
      document.head.appendChild(st)
    }
    const font = ap.font && AP_FONTS[ap.font] && ap.font !== 'poppins' ? AP_FONTS[ap.font][1] : ''
    const size = ap.size && ap.size !== 100 ? ap.size / 100 : 0
    st.textContent =
      (font
        ? `html{--byk-font-ui:${font};--byk-font-mono:${font}}body,body [style*="Poppins"],body [style*="--byk-font-ui"]{font-family:${font}!important}`
        : '') + (size ? `main>*:not(:has(canvas)){zoom:${size}}` : '')
    // 3) Accent colour
    const acc = ap.accent && AP_ACCENTS[ap.accent] && ap.accent !== 'ocean' ? AP_ACCENTS[ap.accent] : null
    const pairs: [string, string][] = []
    if (acc) {
      const names = ['sky', 'indigo', 'violet']
      acc.forEach((h, i) => {
        html.style.setProperty('--byk-' + names[i], h)
        const [r, g, b] = apHex(h)
        const [R, G, B] = AP_ORIG[i]
        pairs.push([`(${R}, ${G}, ${B}`, `(${r}, ${g}, ${b}`])
        pairs.push([AP_ACCENTS.ocean[i], h])
        pairs.push([AP_ACCENTS.ocean[i].toUpperCase(), h])
      })
      html.style.setProperty('--byk-gradient', `linear-gradient(90deg,${acc[0]},${acc[1]},${acc[2]})`)
      for (const [k, i] of [
        ['sky-300', 0],
        ['sky-400', 0],
        ['sky-500', 0],
        ['indigo-400', 1],
        ['indigo-500', 1],
        ['indigo-600', 1],
        ['violet-400', 2],
        ['violet-500', 2],
        ['purple-500', 2],
      ] as [string, number][])
        html.style.setProperty('--color-' + k, acc[i])
    }
    const ATTRS = ['style', 'fill', 'stroke', 'stop-color']
    const fix = (el: Element) => {
      if (el.closest('[data-byk-ap]')) return // the accent swatches keep their true colours
      for (const a of ATTRS) {
        const v = el.getAttribute(a)
        if (!v) continue
        let o = v
        for (const [f, t] of pairs) if (o.includes(f)) o = o.split(f).join(t)
        if (o !== v) el.setAttribute(a, o)
      }
    }
    const sweep = (root: Element) => {
      fix(root)
      root.querySelectorAll('[style],[fill],[stroke],[stop-color]').forEach(fix)
    }
    let amo: MutationObserver | null = null
    if (pairs.length) {
      sweep(document.body)
      amo = new MutationObserver(ms => {
        for (const m of ms) {
          if (m.type === 'attributes') fix(m.target as Element)
          else
            m.addedNodes.forEach(n => {
              if (n.nodeType === 1) sweep(n as Element)
            })
        }
      })
      amo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ATTRS })
    }
    // 4) Controls in Settings > APPEARANCE (found by its three colour dots, so it works in every language)
    const isDot = (e: Element) => e.children.length === 0 && !(e.textContent || '').trim()
    const rgbOf = (e: Element) => getComputedStyle(e).backgroundColor.replace(/\s/g, '')
    const okSets = Object.values(AP_ACCENTS).map(s => s.map(h => 'rgb(' + apHex(h).join(',') + ')').join('|'))
    let panel: HTMLElement | null = null
    const btn = (text: string, on: boolean, click: () => void, extra?: Partial<CSSStyleDeclaration>) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = text
      Object.assign(
        b.style,
        {
          padding: '4px 10px',
          borderRadius: '999px',
          fontSize: '10px',
          letterSpacing: '.08em',
          cursor: 'pointer',
          border: '1px solid ' + (on ? 'var(--byk-sky)' : 'var(--byk-line)'),
          color: on ? 'var(--byk-sky)' : 'var(--byk-sub)',
          background: on ? 'color-mix(in srgb, var(--byk-sky) 12%, transparent)' : 'transparent',
          fontWeight: on ? '600' : '400',
        },
        extra || {},
      )
      b.addEventListener('click', e => {
        e.preventDefault()
        e.stopPropagation()
        click()
      })
      return b
    }
    const save = (patch: Ap, reload = true) => {
      const a = { ...apGet(), ...patch }
      apSet(a)
      ap = a
      if (reload) location.reload()
      else paint()
    }
    function paint() {
      if (!panel) return
      const labelTpl = panel.dataset.lbl || '',
        labelCls = panel.dataset.lcls || ''
      panel.innerHTML = ''
      const row = (label: string, ...kids: HTMLElement[]) => {
        const r = document.createElement('div')
        Object.assign(r.style, {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '8px 0',
          flexWrap: 'wrap',
        })
        const l = document.createElement('div')
        l.textContent = label
        if (labelTpl) l.setAttribute('style', labelTpl)
        if (labelCls) l.className = labelCls
        const w = document.createElement('div')
        Object.assign(w.style, {
          display: 'flex',
          gap: '6px',
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
          marginLeft: 'auto',
        })
        kids.forEach(k => w.appendChild(k))
        r.append(l, w)
        panel!.appendChild(r)
      }
      const th = ap.theme || (html.getAttribute('data-theme') === 'light' ? 'light' : 'dark')
      row(
        'THEME',
        ...(
          [
            ['dark', 'VOID DARK'],
            ['light', 'LIGHT'],
            ['system', 'FOLLOW DEVICE'],
          ] as const
        ).map(([k, t]) => btn(t, th === k, () => save({ theme: k }))),
      )
      const cur = ap.accent && AP_ACCENTS[ap.accent] ? ap.accent : 'ocean'
      row(
        'ACCENT COLOUR',
        ...Object.entries(AP_ACCENTS).map(([k, c]) => {
          const b = btn('', k === cur, () => save({ accent: k }), {
            padding: '3px',
            display: 'inline-flex',
            gap: '2px',
          })
          b.title = k
          c.forEach(h => {
            const s = document.createElement('span')
            Object.assign(s.style, {
              width: '10px',
              height: '10px',
              borderRadius: '3px',
              background: h,
              display: 'inline-block',
            })
            b.appendChild(s)
          })
          return b
        }),
      )
      const sz = ap.size || 100
      row('TEXT SIZE', ...AP_SIZES.map(([v, t]) => btn(t, sz === v, () => save({ size: v }))))
      const fo = ap.font && AP_FONTS[ap.font] ? ap.font : 'poppins'
      row(
        'FONT',
        ...Object.entries(AP_FONTS).map(([k, [t, fam]]) =>
          btn(t, fo === k, () => save({ font: k }), { fontFamily: fam }),
        ),
      )
      const reset = btn('RESET TO DEFAULT', false, () => {
        try {
          localStorage.removeItem(AP_KEY)
          localStorage.setItem('byk-theme', 'dark')
        } catch {}
        location.reload()
      })
      const note = document.createElement('div')
      note.textContent = 'SAVED IN THIS BROWSER'
      if (labelTpl) note.setAttribute('style', labelTpl)
      if (labelCls) note.className = labelCls
      note.style.opacity = '.7'
      row('', note, reset)
    }
    const findCard = () => {
      if (panel && document.body.contains(panel)) return
      panel = null
      const cands = Array.from(document.querySelectorAll('main div')).filter(
        e => e.children.length === 3 && !e.closest('[data-byk-ap]'),
      )
      for (const c of cands) {
        const kids = Array.from(c.children)
        if (!kids.every(isDot)) continue
        const set = kids.map(rgbOf).join('|')
        if (!okSets.includes(set)) continue
        // c = the three dots; its row holds the COLOR SCHEME label; the THEME row is just above
        let rowEl: Element = c
        while (rowEl.parentElement && rowEl.parentElement.children.length === 1) rowEl = rowEl.parentElement
        rowEl = rowEl.parentElement || rowEl
        const body = rowEl.parentElement
        if (!body) continue
        const themeRow = rowEl.previousElementSibling
        const lbl = rowEl.firstElementChild as HTMLElement | null
        ;(rowEl as HTMLElement).style.display = 'none'
        if (themeRow) (themeRow as HTMLElement).style.display = 'none'
        panel = document.createElement('div')
        panel.setAttribute('data-byk-ap', '1')
        if (lbl && lbl !== c) {
          panel.dataset.lbl = lbl.getAttribute('style') || ''
          panel.dataset.lcls = typeof lbl.className === 'string' ? lbl.className : ''
        }
        body.insertBefore(panel, rowEl.nextSibling)
        paint()
        console.log('byk-appearance controls added')
        return
      }
    }
    let t: any = null
    const fmo = new MutationObserver(() => {
      if (t) return
      t = setTimeout(() => {
        t = null
        if (location.pathname.startsWith('/settings')) findCard()
      }, 300)
    })
    fmo.observe(document.body, { childList: true, subtree: true })
    if (location.pathname.startsWith('/settings')) setTimeout(findCard, 300)
    return () => {
      mq.removeEventListener('change', onMq)
      tmo.disconnect()
      amo?.disconnect()
      fmo.disconnect()
    }
  }, [])
}
