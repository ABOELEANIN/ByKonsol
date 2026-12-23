import { readOwnIcon } from '@/lib/siteIcons'

// A picture uploaded in ICON LIBRARY. Its address changes with every upload, so it may be kept for a year.
export async function GET(_: Request, { params }: { params: Promise<Record<'name' | 'theme' | 'version', string>> }) {
  const { name, theme, version } = await params
  const picture = await readOwnIcon(name, theme, version)
  if (!picture) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new Response(picture.bytes, {
    headers: {
      'Content-Type': picture.type,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
