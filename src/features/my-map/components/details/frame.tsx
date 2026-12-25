import type { CSSProperties } from 'react'

// the details panel: a card on the right, or a sheet at the bottom on a phone (min: only its header shows)
export function panelBox(narrow: boolean, min: boolean): CSSProperties {
  const base: CSSProperties = {
    position: 'absolute',
    zIndex: 1001,
    background: 'var(--byk-surface)',
    border: '1px solid var(--byk-border)',
    boxShadow: '0 10px 40px rgba(0,0,0,.45)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    animation: 'bykMmIn .22s ease-out',
  }
  if (narrow)
    return {
      ...base,
      insetInlineStart: 0,
      insetInlineEnd: 0,
      bottom: 0,
      height: min ? undefined : '58%',
      borderRadius: '14px 14px 0 0',
      borderBottom: 'none',
    }
  return {
    ...base,
    top: 10,
    bottom: 10,
    insetInlineEnd: 10,
    width: 360,
    maxWidth: 'calc(100% - 20px)',
    borderRadius: 10,
  }
}
/** What scrolls below the head; folded away with the sheet */
export const panelBody = (narrow: boolean, min: boolean): CSSProperties => ({
  overflowY: 'auto',
  padding: '10px 14px 14px',
  flex: 1,
  display: narrow && min ? 'none' : undefined,
})
export function Grip({ min, onMin, color }: { min: boolean; onMin: (m: boolean) => void; color: string }) {
  return (
    <button
      type="button"
      onClick={() => onMin(!min)}
      aria-label={min ? 'Show details' : 'Hide details'}
      title={min ? 'Show details' : 'Hide details'}
      style={{
        flexShrink: 0,
        width: '100%',
        padding: '7px 0 5px',
        background: 'transparent',
        border: 'none',
        borderTop: `3px solid ${color}`,
        cursor: 'pointer',
      }}
    >
      <span
        style={{
          display: 'block',
          width: 44,
          height: 5,
          borderRadius: 3,
          background: 'var(--byk-muted)',
          margin: '0 auto',
        }}
      />
    </button>
  )
}
