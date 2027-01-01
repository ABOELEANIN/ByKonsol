// Lines of the menu that open a page on one part of its list: the shipments of one flow, the imports, one tab.
// The address names the part, so the page itself can change it, and the menu marks the line that is open.
import type { NavItem, Role } from './sidebarNav'

const CUSTOMS: Role[] = ['super_admin', 'portal_admin', 'logistics_manager']
const SHIPPING: Role[] = [...CUSTOMS, 'stakeholder_user']

const view = (href: string, label: string, roles: Role[] = CUSTOMS): NavItem => ({ href, label, icon: '⚖', roles })

export const menuViews: NavItem[] = [
  view('/shipments?module=FIN', 'FOREIGN INBOUND', SHIPPING),
  view('/shipments?module=FOU', 'FOREIGN OUTBOUND', SHIPPING),
  view('/shipments?module=LIN', 'MAINLAND INBOUND', SHIPPING),
  view('/shipments?module=LOU', 'MAINLAND OUTBOUND', SHIPPING),
  view('/customs/files?way=IMPORT', 'IMPORT FILES'),
  view('/customs/files?way=EXPORT', 'EXPORT FILES'),
  view('/customs?way=IMPORT', 'IMPORT DECLARATIONS', SHIPPING),
  view('/customs?way=EXPORT', 'EXPORT DECLARATIONS', SHIPPING),
  view('/customs/claims?tab=REFUSED', 'REFUSED GOODS'),
  view('/customs/claims?tab=TAD', 'TEMPORARY ADMISSION'),
  view('/customs/claims?tab=DRAWBACK', 'DUTY DRAWBACK'),
  view('/customs/claims?tab=MACHINERY', 'TEMPORARY MACHINERY'),
  view('/customs/claims?tab=PROGRAMMES', 'SUPPORT PROGRAMMES'),
  view('/customs/claims?tab=FORECAST', 'EXPORT MONEY & EXPECTED SUPPORT'),
]
