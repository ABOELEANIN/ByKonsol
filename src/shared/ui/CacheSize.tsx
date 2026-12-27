'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useT } from '@/infra/i18n/client'
import { mapProgress, onMapProgress } from '@/infra/cache/mapProgress'

// How much this app keeps on the device (map pictures, lists, settings), read from the browser, and how far the download
// of the map pictures is. The percent is of what there is to download. It is not of the 8 GB that map-sw.js may use at most:
// that is a limit, and shown as a target it made a finished download look stuck (27 Dec).
// Shown in the installed app and in a browser tab alike: both use the same storage.
const size = (n: number) =>
  n >= 1073741824
    ? `${(n / 1073741824).toFixed(2).replace(/\.00$/, '')} GB`
    : `${Math.max(0, Math.round(n / 1048576))} MB`

export default function CacheSize() {
  const t = useT()
  const [used, setUsed] = useState<number | null>(null)
  const map = useSyncExternalStore(onMapProgress, mapProgress, () => null)
  useEffect(() => {
    if (!navigator.storage?.estimate) return
    const read = () =>
      navigator.storage
        .estimate()
        .then(e => setUsed(e.usage ?? 0))
        .catch(() => {})
    read()
    const id = setInterval(read, 30_000) // the map download keeps growing in the background
    return () => clearInterval(id)
  }, [])
  if (used === null) return null
  const label = map?.busy ? t('Downloading') : t('Saved on this device')
  return (
    <div title={label} style={{ marginTop: 4, fontFamily: "'Poppins',sans-serif" }}>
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
          visibility: map ? 'visible' : 'hidden', // its room stays free, so the menu does not move when it comes
          height: 6,
          borderRadius: 3,
          background: '#334155',
          overflow: 'hidden',
          marginTop: 3,
        }}
      >
        <div
          style={{
            width: Math.max(map?.pct ?? 0, 2) + '%',
            height: '100%',
            background: '#22C55E',
            transition: 'width .2s',
          }}
        />
      </div>
      <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--byk-text)', marginTop: 2 }}>
        <bdi dir="ltr">{size(used)}</bdi>
        {map && ' · '}
        {map && (map.complete ? `${t('All downloaded')} ✓` : <bdi dir="ltr">{map.pct}%</bdi>)}
      </div>
    </div>
  )
}
