'use client'
// Side menu layout set by the Portal Super Admin (18 Dec 2026). One layout for every user.
// public.nav_menu_nodes holds groups (nested to any depth) and links. Empty = the built-in menu.
// Role rules still decide which links each user sees; groups with nothing visible are hidden.
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { getNavMenu } from '../data/menu'
import type { LayoutRow } from '../lib/menuTree'

export { buildTree, currentHref } from '../lib/menuTree'
export type { LayoutRow, NavLink, TreeNode } from '../lib/menuTree'

const CACHE = 'byk-nav-layout'
const NAV_EVENT = 'byk-nav-layout'

/** The saved layout (null = built-in menu). `known` = what the server sent with the page; without it the browser keeps a copy, so
 *  that the menu does not jump. */
export function useNavLayout(known?: LayoutRow[]): LayoutRow[] | null {
  const [rows, setRows] = useState<LayoutRow[] | null>(known?.length ? known : null)
  const asks = !known
  useEffect(() => {
    let off = false
    try {
      const c = asks && localStorage.getItem(CACHE)
      if (c) {
        const v = JSON.parse(c)
        if (Array.isArray(v) && v.length) setRows(v)
      }
    } catch {}
    const load = () =>
      getNavMenu(createClient()).then(({ data, error }) => {
        if (off || error) return
        const v = Array.isArray(data) && data.length ? (data as LayoutRow[]) : null
        setRows(v)
        try {
          if (v) localStorage.setItem(CACHE, JSON.stringify(v))
          else localStorage.removeItem(CACHE)
        } catch {}
      })
    if (asks) load()
    const on = () => load()
    window.addEventListener(NAV_EVENT, on)
    return () => {
      off = true
      window.removeEventListener(NAV_EVENT, on)
    }
  }, [asks])
  return rows
}

export function storeNavLayout(rows: LayoutRow[] | null) {
  try {
    if (rows && rows.length) localStorage.setItem(CACHE, JSON.stringify(rows))
    else localStorage.removeItem(CACHE)
  } catch {}
  try {
    window.dispatchEvent(new Event(NAV_EVENT))
  } catch {}
}
