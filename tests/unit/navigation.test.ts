// @vitest-environment jsdom
// The router of src/shared/lib/nav.tsx: pages in, addresses out, and the same object after router.refresh().
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { AddressBook, useRouter } from '@/shared/lib/nav'

const next = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => next }))
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

it('the menu that comes again does not start the effects of a page again, and the newest address is used', () => {
  let started = 0
  let router = next as unknown as ReturnType<typeof useRouter>
  function Page() {
    const mine = useRouter()
    useEffect(() => {
      started++
      router = mine
    }, [mine])
    return null
  }
  const root = createRoot(document.createElement('div'))
  const menu = (group: string) => {
    const value = { to: (page: string) => group + page, from: (page: string) => page }
    act(() => root.render(createElement(AddressBook, { value } as never, createElement(Page))))
  }
  menu('/first')
  menu('/second')
  expect(started).toBe(1)
  router.push('/shipments')
  router.replace('/customs')
  expect(next.push).toHaveBeenCalledWith('/second/shipments')
  expect(next.replace).toHaveBeenCalledWith('/second/customs')
  act(() => root.unmount())
})
