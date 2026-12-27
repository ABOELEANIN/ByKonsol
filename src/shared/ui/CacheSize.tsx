'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useT } from '@/infra/i18n/client'
import { mapProgress, onMapProgress } from '@/infra/cache/mapProgress'

// How much this app keeps on the device (map pictures, lists, settings), read from the browser.
// The bar and its percent are of the 8 GB (the owner wants to see that limit). A finished download is far below it, so the line
// above the bar says in words whether the map pictures are still coming (27 Dec); the percent of the download is in the title.
// Shown in the installed app and in a browser tab alike: both use the same storage.
const LIMIT = 8 * 1073741824 // the map storage cap in public/map-sw.js
/** What the app may keep here: the cap, or 80% of what this browser gives when that is less (the same rule as map-sw.js) */
const roomOf = (e: StorageEstimate) => Math.min(LIMIT, (e.quota || LIMIT) * 0.8)
const size = (n: number) =>
  n >= 1073741824
    ? `${(n / 1073741824).toFixed(2).replace(/\.00$/, '')} GB`
    : `${Math.max(0, Math.round(n / 1048576))} MB`

export default function CacheSize() {
  const t = useT()
  const [kept, setKept] = useState<{ used: number; room: number } | null>(null)
  const map = useSyncExternalStore(onMapProgress, mapProgress, () => null)
  useEffect(() => {
    if (!navigator.storage?.estimate) return
    const read = () =>
      navigator.storage
        .estimate()
        .then(e => setKept({ used: e.usage ?? 0, room: roomOf(e) }))
        .catch(() => {})
    read()
    const id = setInterval(read, 30_000) // the map download keeps growing in the background
    return () => clearInterval(id)
  }, [])
  if (!kept) return null
  const { used, room } = kept
  // same look as the "PREPARING YOUR DATA" bar: grey track, green fill, percent of what the app may keep
  const pct = Math.min(100, Math.round((used / room) * 100))
  const label = map?.complete ? `${t('All downloaded')} ✓` : map?.busy ? t('Downloading') : t('Saved on this device')
  return (
    <div
      title={map?.busy ? `${label} · ${map.pct}%` : label}
      style={{ marginTop: 4, fontFamily: "'Poppins',sans-serif" }}
    >
      <div
        style={{
          fontSize: 10,
          color: 'var(--byk-sub)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {label}
      </div>
      <div
        style={{
          height: 6,
          borderRadius: 3,
          background: '#334155',
          overflow: 'hidden',
          marginTop: 3,
        }}
      >
        <div
          style={{ width: Math.max(pct, 2) + '%', height: '100%', background: '#22C55E', transition: 'width .2s' }}
        />
      </div>
      <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--byk-text)', marginTop: 2 }}>
        <bdi dir="ltr">
          {size(used)} / {size(room)} · {pct}%
        </bdi>
      </div>
    </div>
  )
}
