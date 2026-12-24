import { C, mono } from '@/shared/ui/kit'

/** The on/off switch of one data source, one job or all of them. */
export function ApiSwitch({
  on,
  onClick,
  disabled,
  dim,
  big,
}: {
  on: boolean
  onClick: () => void
  disabled?: boolean
  dim?: boolean
  big?: boolean
}) {
  const { w, h, fontSize } = big ? { w: 46, h: 24, fontSize: 13 } : { w: 36, h: 20, fontSize: 12 }
  const k = h - 4
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={e => {
        e.stopPropagation()
        onClick()
      }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        background: 'none',
        border: 'none',
        padding: 0,
        cursor: disabled ? 'wait' : 'pointer',
        opacity: disabled || dim ? 0.5 : 1,
      }}
    >
      <span
        style={{
          position: 'relative',
          width: w,
          height: h,
          borderRadius: h / 2,
          background: on ? C.green : C.border,
          transition: 'background .15s',
          flexShrink: 0,
          direction: 'ltr',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: on ? w - k - 2 : 2,
            width: k,
            height: k,
            borderRadius: '50%',
            background: '#fff',
            transition: 'left .15s',
            boxShadow: '0 1px 2px rgba(0,0,0,.3)',
          }}
        />
      </span>
      <span
        style={{
          fontFamily: mono,
          fontSize,
          fontWeight: 600,
          color: on ? C.green : C.muted,
          minWidth: 28,
        }}
      >
        {on ? 'ON' : 'OFF'}
      </span>
    </button>
  )
}
