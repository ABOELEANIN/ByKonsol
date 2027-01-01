// Work roles (table ops.work_role): how far an internal user goes in each area of customs, cost and audit. Managers and portal
// admins need none. The database checks every call; here it is only decided which pages are shown.

export type Area =
  | ('ORDERS' | 'SHIPMENTS' | 'DUTY' | 'SETTLEMENTS' | 'QUALITY' | 'ZONES')
  | ('INDUSTRY' | 'YEAR' | 'ORIGIN' | 'COST' | 'OVERVIEW')
/** 1 sees, 2 prepares, 3 approves the work of somebody else */
export type Work = Partial<Record<Area, number>>

/** The area that opens a page of the menu */
const PAGES: Record<string, Area> = {
  '/customs/files': 'DUTY',
  '/customs/authorities': 'DUTY',
  '/customs/finance': 'DUTY',
  '/customs/compliance': 'DUTY',
  '/customs/reconciliation': 'DUTY',
  '/customs/reports': 'OVERVIEW',
  '/customs/custody': 'DUTY',
  '/customs/claims': 'DUTY',
  '/customs/obligations': 'DUTY',
  '/customs/settlements': 'SETTLEMENTS',
  '/customs/zones': 'ZONES',
  '/customs/economic-zones': 'ZONES',
  '/customs/warehouses': 'DUTY',
  '/customs/transit': 'DUTY',
  '/customs/exports': 'DUTY',
  '/customs/temporary-exports': 'DUTY',
  '/customs/re-exports': 'DUTY',
  '/customs/re-imports': 'DUTY',
  '/customs/ida': 'INDUSTRY',
  '/customs/ica': 'INDUSTRY',
  '/customs/yearly': 'YEAR',
  '/customs/origin': 'ORIGIN',
  '/customs/qiz': 'ORIGIN',
  '/customs/landed-cost': 'COST',
  '/customs/cost-adjustments': 'COST',
  '/customs/books': 'COST',
  '/customs/jobs': 'YEAR',
  '/customs/control-tower': 'OVERVIEW',
  '/customs/trace': 'OVERVIEW',
}
export const levelOf = (work: Work | undefined, area: Area) => work?.[area] ?? 0
/** Whether a work role opens this page of the menu */
export function workOpens(work: Work | undefined, href: string) {
  const area = PAGES[href.split('?')[0]]
  return !!area && levelOf(work, area) > 0
}
export const areaOf = (page: string) => PAGES[page]
