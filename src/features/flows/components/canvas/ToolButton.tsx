import { C, mono } from '@/shared/ui/kit'

type Props = { label: string; onClick: () => void; disabled?: boolean; title?: string; color?: string }

export const ToolButton = ({ label, onClick, disabled, title, color }: Props) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    style={{
      cursor: disabled ? 'default' : 'pointer',
      opacity: disabled ? 0.4 : 1,
      fontFamily: mono,
      fontSize: 12,
      minWidth: 28,
      height: 26,
      padding: '0 8px',
      borderRadius: 6,
      border: `1px solid ${C.border}`,
      background: C.surface,
      color: color || C.sec,
    }}
  >
    {label}
  </button>
)
