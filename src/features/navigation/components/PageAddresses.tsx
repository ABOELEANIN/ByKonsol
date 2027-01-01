'use client'
import { useMemo, type ReactNode } from 'react'
import { AddressBook } from '@/shared/lib/nav'
import { addressOf, pageOf, placesOf } from '../lib/address'

/** The addresses outside the pages with the menu, such as the sign-in page: those of the built-in menu */
export function PageAddresses({ children }: { children: ReactNode }) {
  const value = useMemo(() => {
    const places = placesOf([])
    return { to: (page: string) => addressOf(places, page), from: pageOf }
  }, [])
  return <AddressBook value={value}>{children}</AddressBook>
}
