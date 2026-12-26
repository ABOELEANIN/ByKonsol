import type { ComponentProps, ReactNode } from 'react'
import { C } from '@/shared/ui/kit'
import { RecordWindow } from '@/shared/ui/register'

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="FREE & ECONOMIC ZONES" {...p} />
)

/** A part of a window under its own title */
export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section style={{ marginTop: 18 }}>
    <h3 style={{ color: C.text, fontSize: 13, margin: '0 0 8px' }}>{title}</h3>
    {children}
  </section>
)
