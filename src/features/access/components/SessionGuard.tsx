'use client'
// Session limit + automation check (2026-12-15). Mounted once in the dashboard layout.
// Registers this sign-in as a phone or computer-browser session, keeps it alive every minute,
// and signs out when the server says the session was ended (limit, admin, idle, automation).
import { useEffect, useRef } from 'react'
import { leaveLoginNote } from '@/infra/session/loginNote'
import { createClient } from '@/infra/supabase/client'
import { sessionFlagBot, sessionPolicy, sessionTouch } from '../data/access'

const MSG: Record<string, string> = {
  limit:
    'You were signed out of all sessions because your account was opened on more devices than allowed (one phone and one computer browser). Sign in again.',
  bot: 'You were signed out of all sessions because automated (non-human) use of your account was detected. Sign in again.',
  admin: 'An administrator signed you out of all sessions. Sign in again.',
  replaced: 'You signed in again on this device, so this older session was closed.',
  idle: 'Your session ended after a period of no activity. Sign in again.',
  signed_out: 'Your session has ended. Sign in again.',
}

/** navigator with User-Agent Client Hints (not in every browser's types). */
type NavHints = Navigator & { userAgentData?: { mobile?: boolean } }

function deviceClass(): 'mobile' | 'browser' {
  const n: NavHints = navigator
  const ua = navigator.userAgent || ''
  if (n.userAgentData && typeof n.userAgentData.mobile === 'boolean' && n.userAgentData.mobile) return 'mobile'
  if (/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua)) return 'mobile'
  if (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1) return 'mobile' // iPadOS
  return 'browser'
}

function deviceId(): string {
  try {
    let id = localStorage.getItem('byk_dev')
    if (!id) {
      id = (crypto as Partial<Crypto>).randomUUID
        ? crypto.randomUUID()
        : String(Date.now()) + Math.random().toString(36).slice(2)
      localStorage.setItem('byk_dev', id as string)
    }
    return id as string
  } catch {
    return ''
  }
}

// Clear signs that a tool, script or AI agent is driving this browser
function hardSignal(): string {
  const n = navigator,
    w = window,
    d = document
  if (n.webdriver === true) return 'webdriver'
  const ua = navigator.userAgent || ''
  const m = ua.match(/HeadlessChrome|PhantomJS|Puppeteer|Playwright|Selenium|Electron/i)
  if (m) return 'user agent: ' + m[0]
  const globals = [
    '__playwright__binding__',
    '__pwInitScripts',
    '_phantom',
    'callPhantom',
    '__nightmare',
    'domAutomation',
    'domAutomationController',
    '__webdriver_evaluate',
    '__selenium_evaluate',
    '__webdriver_script_fn',
    '__driver_evaluate',
    '__selenium_unwrapped',
    '__fxdriver_unwrapped',
    '_Selenium_IDE_Recorder',
    '__lastWatirAlert',
  ]
  for (const g of globals) if (g in w) return 'automation object: ' + g
  try {
    for (const k of Object.keys(d)) if (/^\$?cdc_|^\$wdc_/.test(k)) return 'chromedriver marker'
  } catch {}
  return ''
}

/** Something people see was clicked: the app itself clicks hidden download links and file pickers after a real click. */
function byScript(target: EventTarget | null) {
  const el = target as (HTMLElement & Partial<HTMLAnchorElement> & Partial<HTMLInputElement>) | null
  if (!el?.isConnected || el.offsetParent === null) return false
  if (el.tagName === 'A') return !el.hasAttribute('download') && !/^(blob|data):/.test(el.href || '')
  return el.tagName !== 'INPUT' || el.type !== 'file'
}

/** Asks again every minute, when the tab is looked at again, and after BACK: the browser then shows the old page as it was, so a
 *  page whose session ended has to leave once more. */
function lookAgain(touch: () => void, startOver: () => void) {
  const iv = setInterval(touch, 60000)
  const onVis = () => {
    if (document.visibilityState === 'visible') touch()
  }
  const onShow = (e: PageTransitionEvent) => {
    if (!e.persisted) return
    startOver()
    touch()
  }
  document.addEventListener('visibilitychange', onVis)
  window.addEventListener('pageshow', onShow)
  return () => {
    clearInterval(iv)
    document.removeEventListener('visibilitychange', onVis)
    window.removeEventListener('pageshow', onShow)
  }
}

export default function SessionGuard() {
  const ended = useRef(false)

  useEffect(() => {
    if (typeof window === 'undefined' || window.self !== window.top) return // the mobile-view frame shares the parent's session
    const supabase = createClient()
    const dev = deviceClass()
    const did = deviceId()

    async function leave(reason: string) {
      if (ended.current) return
      ended.current = true
      try {
        await supabase.auth.signOut({ scope: 'local' })
      } catch {}
      leaveLoginNote(MSG[reason] || MSG.signed_out)
      window.location.href = '/login'
    }
    async function touch() {
      if (ended.current) return
      try {
        const { data, error } = await sessionTouch(supabase, {
          p_device: dev,
          p_device_id: did,
          p_user_agent: navigator.userAgent,
        })
        if (!error && data && data.ok === false) leave(data.reason || 'signed_out')
      } catch {}
    }
    async function flag(signal: string) {
      if (ended.current) return
      try {
        const { data, error } = await sessionFlagBot(supabase, { p_signal: signal })
        if (!error && data && data.ok === false) leave('bot')
      } catch {}
    }

    touch()
    const stopLooking = lookAgain(touch, () => {
      ended.current = false
    })

    // Automation check (off for the Portal Super Admin when the Super Admin setting exempts them)
    const offs: (() => void)[] = []
    Promise.resolve(sessionPolicy(supabase))
      .then(({ data }) => {
        if (!data || !(data as { bot_check?: boolean }).bot_check || ended.current) return
        const hard = hardSignal()
        if (hard) {
          flag(hard)
          return
        }
        let lastTrusted = 0,
          lastMove: { x: number; y: number; t: number } | null = null
        let jumps = 0,
          fakeClicks = 0,
          fakeTyping = 0
        const on = <E extends Event>(type: string, fn: (e: E) => void) => {
          const h = fn as EventListener
          window.addEventListener(type, h, true)
          offs.push(() => window.removeEventListener(type, h, true))
        }
        const isField = (el: EventTarget | null) =>
          el instanceof Element && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || '')
        on('pointermove', (e: PointerEvent) => {
          if (e.isTrusted) lastMove = { x: e.clientX, y: e.clientY, t: Date.now() }
        })
        for (const t of ['keydown', 'pointerdown', 'touchstart', 'paste', 'wheel', 'compositionstart'])
          on(t, (e: Event) => {
            if (e.isTrusted) lastTrusted = Date.now()
          })
        // A mouse that presses on a spot it never moved to (the cursor jumps), again and again
        on('pointerdown', (e: PointerEvent) => {
          if (!e.isTrusted || e.pointerType !== 'mouse') return
          const far = !lastMove || Math.abs(lastMove.x - e.clientX) > 3 || Math.abs(lastMove.y - e.clientY) > 3
          if (far) {
            if (++jumps >= 3) flag('mouse jumps onto targets without moving')
          } else jumps = Math.max(0, jumps - 1)
        })
        // Clicks and typing made by a script, with no real key, tap or mouse press just before
        on('click', (e: MouseEvent) => {
          if (e.isTrusted || Date.now() - lastTrusted < 1500) return
          if (!byScript(e.target)) return
          if (++fakeClicks >= 2) flag('clicks injected by a script')
        })
        on('input', (e: Event) => {
          if (e.isTrusted || !isField(e.target) || Date.now() - lastTrusted < 1500) return
          if (++fakeTyping >= 2) flag('text typed by a script')
        })
      })
      .catch(() => {})

    return () => {
      stopLooking()
      offs.forEach(f => f())
    }
  }, [])

  return null
}
