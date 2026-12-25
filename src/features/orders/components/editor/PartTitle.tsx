import type { ReactNode } from 'react'
import { C, mono } from '@/shared/ui/kit'

export function PartTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>{title}</div>
      {children}
    </div>
  )
}
