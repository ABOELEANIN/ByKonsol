import type { ReactNode } from 'react'
import { AppIcon } from '@/shared/ui/PageIcon'
import type { IconName } from '@/shared/ui/iconMap'

/** Drawn sign of a map button, until its picture is uploaded in ICON LIBRARY. */
export function MapSign({ name, weight = 2, children }: { name: IconName; weight?: number; children: ReactNode }) {
  return (
    <AppIcon name={name} size={18} on="light">
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ display: 'block' }}
      >
        {children}
      </svg>
    </AppIcon>
  )
}
