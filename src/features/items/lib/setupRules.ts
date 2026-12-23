// Rules of GOODS & SERVICES SETUP: the price list shown, a stock move, and the accounts of a type.

/** The chosen price list; without a choice, or when it was removed, the default one or else the first. */
export const listShown = <L extends { code: string; is_default: boolean }>(lists: L[], chosen: string): L | undefined =>
  lists.find(l => l.code === chosen) || lists.find(l => l.is_default) || lists[0]

/** Moves that bring goods in at a cost. */
export const COSTED = ['OPENING', 'RECEIPT', 'PRODUCE']

type Move = {
  move_type: string
  item_code: string
  qty: string | number
  site_code: string
  to_site: string
  unit_cost: string | number
}

/** What the database needs before a move can be posted. */
export const moveReady = (m: Move) =>
  !!m.item_code && !!Number(m.qty) && (m.move_type !== 'TRANSFER' || (!!m.to_site && m.to_site !== m.site_code))

/** The move as it is sent: a cost or a second site typed for another kind of move is left out. */
export const moveToPost = <M extends Move>(m: M): M => ({
  ...m,
  unit_cost: COSTED.includes(m.move_type) ? m.unit_cost : '',
  to_site: m.move_type === 'TRANSFER' ? m.to_site : '',
})

export const ACCOUNTS = ['inventory_account', 'cogs_account', 'revenue_account', 'expense_account'] as const
export type Accounts = Record<(typeof ACCOUNTS)[number], string>

/** The accounts of a type: what was typed, else what is saved. */
export const accountsOf = (saved: Partial<Record<keyof Accounts, string | null>>, typed: Partial<Accounts> = {}) =>
  Object.fromEntries(ACCOUNTS.map(a => [a, typed[a] ?? saved[a] ?? ''])) as Accounts
