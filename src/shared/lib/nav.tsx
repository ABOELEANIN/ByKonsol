'use client'
// Moving between pages. The code names a page by its folder under src/app ("/customs/files"); people see its address, which is its
// place in the side menu (docs/adr/0123). These three stand in for the ones of Next.js and translate between the two. The menu hands
// them the addresses (features/navigation); without it, as on the sign-in page, a page
// is its own address.
import NextLink from 'next/link'
import { usePathname as useNextPathname, useRouter as useNextRouter } from 'next/navigation'
import {
  createContext,
  useContext,
  useInsertionEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type ReactNode,
} from 'react'

type Addresses = {
  /** page -> address */
  to: (page: string) => string
  /** address -> page */
  from: (address: string) => string
}
const same = (path: string) => path
const Book = createContext<Addresses>({ to: same, from: same })

export const AddressBook = ({ value, children }: { value: Addresses; children: ReactNode }) => (
  <Book.Provider value={value}>{children}</Book.Provider>
)

/** For a link that is copied or sent: the address of a page */
export const useAddresses = () => useContext(Book)

/** The page that is open, whatever its address is now */
export function usePathname(): string {
  const { from } = useContext(Book)
  return from(useNextPathname() || '')
}

/** Stays the same object when the menu comes again with router.refresh(): an effect that names it would run once more */
export function useRouter(): ReturnType<typeof useNextRouter> {
  const router = useNextRouter()
  const { to } = useContext(Book)
  const now = useRef(to)
  useInsertionEffect(() => {
    now.current = to
  }, [to])
  return useMemo(
    () => ({
      ...router,
      push: (page, ...options) => router.push(now.current(page), ...options),
      replace: (page, ...options) => router.replace(now.current(page), ...options),
      prefetch: (page, ...options) => router.prefetch(now.current(page), ...options),
    }),
    [router],
  )
}

/** A link to a page of the app */
export default function Link({ href, ...rest }: ComponentProps<typeof NextLink>) {
  const { to } = useContext(Book)
  return <NextLink href={typeof href === 'string' ? to(href) : href} {...rest} />
}
