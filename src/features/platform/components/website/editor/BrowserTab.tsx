'use client'
import { BYK_ICON_SVG, DEFAULT_TAB_TITLE } from '@/lib/siteTab'
import type { WebsiteModel } from '../../../hooks/useWebsiteEditor'

/** The title and icon every page shows in the browser tab. */
export function BrowserTab({ m }: { m: WebsiteModel }) {
  const { c, set, flash } = m
  const upload = (f: File | undefined) => {
    if (!f) return
    if (f.size > 100 * 1024) {
      flash('The icon must be 100 KB or smaller. A square PNG or SVG of 64 × 64 px works best.', false)
      return
    }
    const r = new FileReader()
    r.onload = () => {
      const icon = String(r.result || '')
      set(x => ({ ...x, tab: { ...x.tab, icon } }))
    }
    r.readAsDataURL(f)
  }
  return (
    <>
      <h3>Browser tab</h3>
      <p className="we-hint">
        What every page of the portal and the website shows in the browser tab. Changes go live when you press Publish.
      </p>
      <div className="we-tabprev" aria-label="Tab preview">
        <img
          src={c.tab.icon || `data:image/svg+xml;utf8,${encodeURIComponent(BYK_ICON_SVG)}`}
          alt=""
          width={16}
          height={16}
        />
        <span>{c.tab.title.trim() || DEFAULT_TAB_TITLE}</span>
      </div>
      <label className="we-field">
        Tab title
        <input
          type="text"
          maxLength={40}
          value={c.tab.title}
          placeholder={DEFAULT_TAB_TITLE}
          onChange={e => {
            const v = e.target.value
            set(x => ({ ...x, tab: { ...x.tab, title: v } }))
          }}
        />
      </label>
      <div className="we-iconrow">
        <label className="we-upload">
          Upload tab icon
          <input
            type="file"
            accept="image/png,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,image/jpeg,image/webp"
            onChange={e => {
              upload(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        <button
          type="button"
          className="we-quiet"
          disabled={!c.tab.icon}
          onClick={() => set(x => ({ ...x, tab: { ...x.tab, icon: '' } }))}
        >
          Use the ByK mark
        </button>
      </div>
    </>
  )
}
