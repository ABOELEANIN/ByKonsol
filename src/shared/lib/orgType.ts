/**
 * What an organization is called on the screens, by its type.
 * An organization that is not a client of the portal is an External Organization (type 'stakeholder' in the database);
 * it becomes a client when it is onboarded.
 */
const ORG_TYPE_LABEL: Record<string, string> = {
  all: 'ALL',
  platform: 'PLATFORM',
  client: 'CLIENT',
  stakeholder: 'EXTERNAL ORGANIZATION',
}

export const orgTypeLabel = (type: string | null | undefined) =>
  type ? ORG_TYPE_LABEL[type] || type.toUpperCase() : ''
