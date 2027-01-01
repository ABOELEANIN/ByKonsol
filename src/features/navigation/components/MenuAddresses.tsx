'use client'
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { AddressBook, useAddresses } from '@/shared/lib/nav'
import { addressOf, pageOf, placesOf } from '../lib/address'
import type { LayoutRow } from '../lib/menuTree'
import { useNavLayout } from './NavLayout'
import type { Role } from './sidebarNav'

const Layout = createContext<LayoutRow[] | null>(null)
/** The saved layout of the menu, without asking for it again */
export const useMenuLayout = () => useContext(Layout)

const NONE: LayoutRow[] = []

/** Some pages write another tab or filter behind the "?" themselves: the address then follows to the line of the menu it is now. */
function KeepAddress() {
  const path = usePathname()
  const asked = useSearchParams().toString()
  const { to } = useAddresses()
  useEffect(() => {
    const { pathname, search, hash } = window.location
    const now = to(pathname + search + hash)
    if (now !== pathname + search + hash) window.history.replaceState(null, '', now)
  }, [path, asked, to])
  return null
}

/** The addresses of the pages for this person. A menu that is saved here changes them at once. */
export function MenuAddresses({
  rows,
  role,
  children,
}: {
  rows: LayoutRow[] | null
  role: Role | null
  children: ReactNode
}) {
  const layout = useNavLayout(rows ?? NONE)
  const value = useMemo(() => {
    const places = placesOf(layout ?? NONE, role)
    return { to: (page: string) => addressOf(places, page), from: pageOf }
  }, [layout, role])
  return (
    <Layout.Provider value={layout}>
      <AddressBook value={value}>
        <KeepAddress />
        {children}
      </AddressBook>
    </Layout.Provider>
  )
}
