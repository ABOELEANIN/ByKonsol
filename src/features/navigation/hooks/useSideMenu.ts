import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppearance } from '@/features/appearance'
import {
  featureAllows,
  moduleAllows,
  useFeatures,
  useModuleBadgeSplit,
  useModulesOff,
} from '@/features/company/features'
import { useCustomsOn } from '@/features/customs/settings'
import { usePathname } from '@/shared/lib/nav'
import { useMenuLayout } from '../components/MenuAddresses'
import { buildTree } from '../lib/menuTree'
import { GROUPS, type Role } from '../components/sidebarNav'
import type { Work } from '@/infra/session/work'
import { openPage, visibleMenu } from '../lib/visibleMenu'

const PINNED = 'byk-sidebar-pinned'
const OPEN_GROUPS = 'byk-side-groups'

/** Something small this browser remembers; without storage it is simply forgotten. */
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {}
}

function useOpenGroups() {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  useEffect(() => {
    try {
      const kept: unknown = JSON.parse(localStorage.getItem(OPEN_GROUPS) || '{}')
      if (kept && typeof kept === 'object') setOpenGroups(kept as Record<string, boolean>)
    } catch {}
  }, [])
  const toggleGroup = (key: string, now: boolean) => {
    const next = { ...openGroups, [key]: !now }
    setOpenGroups(next)
    remember(OPEN_GROUPS, JSON.stringify(next))
  }
  return { openGroups, toggleGroup }
}

/** Pinned = always open and pushes the page. Unpinned = a slim rail of icons that opens over the page on hover. */
function usePin() {
  const [pinned, setPinned] = useState(true)
  const [hover, setHover] = useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem(PINNED) === '0') setPinned(false)
    } catch {}
  }, [])
  const togglePin = () => {
    setPinned(!pinned)
    setHover(false)
    remember(PINNED, pinned ? '0' : '1')
  }
  return { pinned, hover, setHover, togglePin }
}

/** On a phone the menu slides in. It takes the keyboard with it, and gives it back when it closes. */
function usePhoneMenu(path: string) {
  const [mobile, setMobile] = useState(false)
  const [menu, setMenu] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const closer = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const on = () => setMobile(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  useEffect(() => {
    setMenu(false)
  }, [path])
  const closeMenu = useCallback(() => {
    setMenu(false)
    opener.current?.focus()
  }, [])
  useEffect(() => {
    if (!menu) return
    closer.current?.focus()
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu()
    }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [menu, closeMenu])
  return { mobile, menu, openMenu: () => setMenu(true), closeMenu, opener, closer }
}

/** The side menu of this person: what is in it, and whether it is pinned, open or slid in. */
export function useSideMenu(role: Role, canBuildProcesses: boolean, work?: Work, provider?: string[]) {
  const path = usePathname()
  const asked = useSearchParams().toString()
  const customsOn = useCustomsOn()
  const features = useFeatures()
  const modulesOff = useModulesOff()
  useAppearance()
  const { pages, top, groups } = visibleMenu({
    role,
    canBuildProcesses,
    work,
    provider,
    customsOn,
    allows: href => featureAllows(href, features) && moduleAllows(href, modulesOff),
  })
  useModuleBadgeSplit(pages.map(p => p.href))
  const layout = useMenuLayout()
  const pin = usePin()
  const phone = usePhoneMenu(`${path}?${asked}`)
  return {
    path,
    /** without a saved layout: the built-in menu */
    tree: buildTree(layout || [], top, groups, GROUPS),
    page: openPage(path, pages, asked),
    ...useOpenGroups(),
    ...pin,
    ...phone,
    open: pin.pinned || pin.hover || phone.mobile,
  }
}
export type SideMenu = ReturnType<typeof useSideMenu>
