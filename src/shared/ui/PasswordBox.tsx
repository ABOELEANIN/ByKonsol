'use client'
import { useState, type ComponentProps } from 'react'

function Eye({ crossed }: { crossed: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <path d="M4 4l16 16" />}
    </svg>
  )
}

type Props = Omit<ComponentProps<'input'>, 'type'> & {
  /** The name of the eye; "Show" for a key or a secret, which is not a password */
  eyeName?: string
}

/** A password field with an eye at its end that shows or hides what was typed. The look comes from `style`. */
export function PasswordBox({ style, disabled, eyeName = 'Show password', ...rest }: Props) {
  const [shown, setShown] = useState(false)
  return (
    <span style={{ position: 'relative', display: 'block' }}>
      <input
        {...rest}
        type={shown ? 'text' : 'password'}
        disabled={disabled}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        style={{ ...style, boxSizing: 'border-box', paddingInlineEnd: 44 }}
      />
      <button
        type="button"
        aria-label={eyeName}
        aria-pressed={shown}
        title={eyeName}
        disabled={disabled}
        onClick={() => setShown(s => !s)}
        style={{
          position: 'absolute',
          insetInlineEnd: 0,
          top: 0,
          bottom: 0,
          width: 42,
          minHeight: 0,
          padding: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
          border: 0,
          borderRadius: 6,
          color: 'var(--byk-sub)',
          cursor: disabled ? 'default' : 'pointer',
        }}
      >
        <Eye crossed={shown} />
      </button>
    </span>
  )
}
