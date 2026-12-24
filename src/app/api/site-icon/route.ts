import { readSiteTab } from '@/lib/siteTab.server'
import { BYK_ICON_SVG } from '@/lib/siteTab'

export const dynamic = 'force-dynamic'

// The browser-tab icon: the picture the Portal Super Admin uploaded in the website editor, or the ByK mark
export async function GET() {
  const { icon } = await readSiteTab()
  const m = /^data:(image\/(?:png|svg\+xml|x-icon|vnd\.microsoft\.icon|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(
    icon || '',
  )
  const headers = { 'Cache-Control': 'public, max-age=300, s-maxage=300', 'X-Content-Type-Options': 'nosniff' }
  if (m) return new Response(Buffer.from(m[2], 'base64'), { headers: { ...headers, 'Content-Type': m[1] } })
  return new Response(BYK_ICON_SVG, { headers: { ...headers, 'Content-Type': 'image/svg+xml' } })
}
