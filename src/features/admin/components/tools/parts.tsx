'use client'
import { C, mono } from '@/shared/ui/kit'
import { moved } from '../../lib/toolSpec'

export const area = {
  width: '100%',
  boxSizing: 'border-box' as const,
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: 9,
  fontFamily: mono,
  fontSize: 13,
}

type IconBtnProps = { children: React.ReactNode; onClick: () => void; label: string; color?: string }
function IconBtn({ children, onClick, label, color = C.sec }: IconBtnProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      style={{ cursor: 'pointer', border: 'none', background: 'none', color, fontSize: 13, padding: '2px 4px' }}
    >
      {children}
    </button>
  )
}

type RowButtonsProps<T> = { rows: T[]; i: number; change: (rows: T[]) => void; remove: string }
/** Up, down and remove for one row of a list. */
export function RowButtons<T>({ rows, i, change, remove }: RowButtonsProps<T>) {
  return (
    <span style={{ display: 'flex', gap: 2 }}>
      <IconBtn label="Move up" onClick={() => change(moved(rows, i, -1))}>
        ↑
      </IconBtn>
      <IconBtn label="Move down" onClick={() => change(moved(rows, i, 1))}>
        ↓
      </IconBtn>
      <IconBtn label={remove} color={C.red} onClick={() => change(rows.filter((_, j) => j !== i))}>
        ✕
      </IconBtn>
    </span>
  )
}
