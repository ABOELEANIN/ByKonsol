'use client'
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/client'

// Installed app only: how much this app keeps on the device (map pictures, lists, settings), read from the browser.
const installed = () =>
  ['standalone', 'window-controls-overlay', 'fullscreen', 'minimal-ui'].some(
    m => window.matchMedia?.(`(display-mode: ${m})`).matches,
  )
const size = (n: number) =>
  n >= 1073741824 ? `${(n / 1073741824).toFixed(2)} GB` : `${Math.max(0, Math.round(n / 1048576))} MB`

export default function CacheSize() {
  const t = useT()
  const [used, setUsed] = useState<number | null>(null)
  useEffect(() => {
    if (!installed() || !navigator.storage?.estimate) return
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
  return (
    <div
      title={t('Saved on this device')}
      style={{
        fontFamily: "'Poppins',sans-serif",
        fontSize: 10,
        color: 'var(--byk-sub)',
        marginTop: 2,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {t('Saved on this device')}: <b style={{ color: '#38BDF8', direction: 'ltr' }}>{size(used)}</b>
    </div>
  )
}
