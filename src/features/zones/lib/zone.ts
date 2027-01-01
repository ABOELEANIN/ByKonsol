// The two kinds of zone, each with a page, tables and functions of its own (docs/adr/0104).
export type Zone = 'FREE_ZONE' | 'ECONOMIC_ZONE'

/** What the page of each kind of zone is called */
export const PAGE: Record<Zone, { title: string; sub: string }> = {
  FREE_ZONE: {
    title: 'FREE ZONES',
    sub: 'Entry permits, goods in customs custody counted and closed per period, production, and what a product consists of when it is sold in the country.',
  },
  ECONOMIC_ZONE: {
    title: 'ECONOMIC ZONES',
    sub: 'The same work for economic zones, with their own permits, rules, fees and periods.',
  },
}
