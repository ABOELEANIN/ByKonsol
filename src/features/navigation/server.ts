// The addresses of the pages on the server, with the menu as it is now (docs/adr/0120).
import type { Db } from '@/infra/supabase/types'
import { getMe } from '@/infra/session/me'
import { rowsOf } from '@/shared/lib/answers'
import { getNavMenu } from './data/menu'
import { addressOf, isCurrent, placesOf } from './lib/address'
import type { LayoutRow } from './lib/menuTree'

/** The layout of the menu that the Portal Super Admin saved; null when it cannot be read */
export async function menuLayout(db: Db): Promise<LayoutRow[] | null> {
  const { data, error } = await getNavMenu(db)
  return error ? null : rowsOf<LayoutRow>(data)
}

/** Whether the menu has this address now. An address from before a page was moved is not kept (owner, 1 Jan 2027). When the
 *  layout cannot be read nobody is turned away. */
export const addressHolds = (rows: LayoutRow[] | null, address: string | null) =>
  !rows || !address || isCurrent(rows, address)

/** The address of a page for the signed-in person */
export async function addressNow(db: Db, page: string): Promise<string> {
  const [rows, me] = await Promise.all([menuLayout(db), getMe()])
  return addressOf(placesOf(rows ?? [], me?.portal_role), page)
}

/** The address of a page for somebody else, for a link in an e-mail */
export const addressForMail = async (db: Db, page: string) => addressOf(placesOf((await menuLayout(db)) ?? []), page)
