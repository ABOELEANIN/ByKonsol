// Where a user's appearance is kept: this browser (instant, also read before the page paints) and the
// user's account (public.ui_table_layouts row with table_key '_appearance', own-row RLS), so the chosen
// and self-built themes follow the user to every device.
import { createClient } from '@/infra/supabase/client'
import { cleanTheme, type ThemeDef } from '../lib/themes'
import type { Json } from '@/infra/supabase/database.types'

export type Ap = {
  theme?: string // a ready-made or own theme id, or 'system' (follow the device: VOID DARK / DAYLIGHT)
  custom?: ThemeDef[] // themes this user built
  size?: number // text size in % (90, 100, 112, 125)
  font?: string // font key
  ts?: number // last change (ms), the newer copy wins between browser and account
}

const AP_KEY = 'byk-appearance'
/** Ready CSS of the chosen theme, applied by the inline script in app/layout.tsx before the page paints. */
export const AP_CSS_KEY = 'byk-theme-css'
const DB_KEY = '_appearance'

const OLD_THEMES = new Map([
  ['dark', 'void'],
  ['light', 'daylight'],
])
const isSize = (v: unknown): v is number => typeof v === 'number' && v >= 80 && v <= 140

/** Older saved values (20 Dec version: theme dark/light/system + accent) mapped to themes. */
function upgrade(raw: unknown): Ap {
  const out: Ap = {}
  if (!raw || typeof raw !== 'object') return out
  const a = raw as Record<string, unknown>
  if (typeof a.theme === 'string') out.theme = OLD_THEMES.get(a.theme) ?? a.theme.slice(0, 40)
  if (Array.isArray(a.custom)) out.custom = a.custom.map(cleanTheme).filter(Boolean).slice(0, 20) as ThemeDef[]
  if (isSize(a.size)) out.size = a.size
  if (typeof a.font === 'string') out.font = a.font.slice(0, 20)
  if (typeof a.ts === 'number') out.ts = a.ts
  return out
}

export function apGet(): Ap {
  try {
    return upgrade(JSON.parse(localStorage.getItem(AP_KEY) || '{}'))
  } catch {
    return {}
  }
}

export function apSetLocal(a: Ap) {
  try {
    localStorage.setItem(AP_KEY, JSON.stringify(a))
  } catch {}
}

async function toAccount(v: Ap) {
  try {
    const sb = createClient()
    const {
      data: { user },
    } = await sb.auth.getUser()
    if (!user) return
    await sb
      .from('ui_table_layouts')
      .upsert({ user_id: user.id, table_key: DB_KEY, pref: v as Json, updated_at: new Date().toISOString() })
  } catch {}
}

/** Saves in this browser now and in the account in the background. */
export function apSave(a: Ap) {
  const v = { ...a, ts: Date.now() }
  apSetLocal(v)
  void toAccount(v)
  return v
}

/** What the account holds: null when there is nothing yet, undefined when nobody can say. */
async function inAccount(): Promise<Ap | null | undefined> {
  try {
    const sb = createClient()
    const {
      data: { user },
    } = await sb.auth.getUser()
    if (!user) return undefined
    const { data, error } = await sb.from('ui_table_layouts').select('pref').eq('table_key', DB_KEY).maybeSingle()
    if (error) return undefined
    return data?.pref ? upgrade(data.pref) : null
  } catch {
    return undefined
  }
}

const changed = (a: Ap | null) => a?.ts || 0

/** The account's copy, when it is newer than this browser's (null otherwise). A newer choice of this browser goes up: the
 *  page opens again right after a choice, which can cut off its first way to the account. */
export async function apFromAccount(local: Ap): Promise<Ap | null> {
  const remote = await inAccount()
  if (remote === undefined) return null
  if (changed(remote) > changed(local)) return remote
  if (changed(local) > changed(remote)) void toAccount(local)
  // a choice of before the account kept them has no time yet
  else if (!remote && (local.theme || local.custom?.length)) apSave(local)
  return null
}
