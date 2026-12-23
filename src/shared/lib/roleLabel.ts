/** What the portal roles are called on the screens. The codes in the database are older than these names: never show a code. */
export const ROLE_LABELS = {
  logistics_director: 'LOGISTICS DIRECTOR',
  super_admin: 'SUPER ADMIN',
  portal_admin: 'PORTAL ADMIN',
  logistics_manager: 'LOGISTICS MANAGER',
  stakeholder_admin: 'EXTERNAL ADMIN',
  stakeholder_user: 'INTERNAL USER',
}

export const roleLabel = (code: string) => (ROLE_LABELS as Record<string, string>)[code] || code.replace(/_/g, ' ')
