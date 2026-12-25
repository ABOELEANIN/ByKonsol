/**
 * What an organization is called on the screens, by its type.
 * An organization that is not a customer of the portal is an External Organization (type 'stakeholder' in the database);
 * it becomes a Portal Customer when it is onboarded.
 */
const ORG_TYPE_LABEL: Record<string, string> = {
  all: 'ALL',
  platform: 'PLATFORM',
  customer: 'PORTAL CUSTOMER',
  stakeholder: 'EXTERNAL ORGANIZATION',
}

export const orgTypeLabel = (type: string | null | undefined) =>
  type ? ORG_TYPE_LABEL[type] || type.toUpperCase() : ''

/** The same, and what an organization is called that no Portal Customer works with yet */
export const directoryLabel = (type: string | null | undefined) => orgTypeLabel(type) || 'GENERAL DIRECTORY'
