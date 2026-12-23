import { ICON_NAME, ownIconsCss, type OwnIcon } from '@/shared/lib/ownIcons'

export const OWN_ICONS_TAG = 'own-icons'

/** Reads public.app_icons on the server, as a visitor: the pictures are also on the website. */
async function read<T>(query: string, seconds: number): Promise<T[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  try {
    const res = await fetch(`${url}/rest/v1/app_icons?${query}`, {
      headers: { apikey: key!, Authorization: `Bearer ${key}` },
      next: { revalidate: seconds, tags: [OWN_ICONS_TAG] },
      // every page waits for this: rather the built-in pictures than a slow page
      signal: AbortSignal.timeout(2500),
    })
    return res.ok ? await res.json() : []
  } catch {
    return []
  }
}

/** Style sheet for the uploaded pictures; ICON LIBRARY refreshes it after a change (api/icons). */
export const readOwnIconsCss = async () =>
  ownIconsCss(await read<OwnIcon>('select=name,updated_at&order=name&limit=1000', 300))

/** One uploaded picture; the light one falls back to the dark one. */
export async function readOwnIcon(name: string, theme: string, version: string) {
  if (!ICON_NAME.test(name) || !/^\d{1,15}$/.test(version)) return null
  // the version is part of the query only to keep the server's copy of an older upload apart
  const [row] = await read<{ dark: string; light: string | null }>(
    `select=dark,light&name=eq.${name}&updated_at=lte.${new Date(Number(version) + 999).toISOString()}`,
    3600,
  )
  const m = /^data:(image\/(?:webp|png));base64,([A-Za-z0-9+/=]+)$/.exec(
    (theme === 'light' && row?.light) || row?.dark || '',
  )
  return m && { type: m[1], bytes: Buffer.from(m[2], 'base64') }
}
