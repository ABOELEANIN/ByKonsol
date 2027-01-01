import { createContext, useContext, type ComponentProps, type ReactNode } from 'react'
import { C } from '@/shared/ui/kit'
import { RecordWindow } from '@/shared/ui/register'
import { PAGE, type Zone } from '../lib/zone'

/** The kind of zone whose page is open */
export const ZoneOfPage = createContext<Zone>('FREE_ZONE')

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker={PAGE[useContext(ZoneOfPage)].title} {...p} />
)

/** A part of a window under its own title */
export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section style={{ marginTop: 18 }}>
    <h3 style={{ color: C.text, fontSize: 13, margin: '0 0 8px' }}>{title}</h3>
    {children}
  </section>
)
