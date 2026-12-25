// The form for external organizations, and the records that go to public.fn_external_organizations_import.
import type { SheetCol, SheetRecord, SheetRow } from '@/shared/lib/sheetForm'

type Choice = { code: string; name: string }

export const partnerCols = (roles: Choice[], types: Choice[]): SheetCol[] => [
  { key: 'partner_code', label: 'External Organization Code', width: 28, note: 'Empty: it is numbered automatically' },
  { key: 'name', label: 'Legal Name', required: true, width: 36 },
  { key: 'legal_name_local', label: 'Local Legal Name', width: 36 },
  { key: 'country', label: 'Country', required: true, note: 'Two letters, for example EG, CN, TR' },
  { key: 'tax', label: 'Tax ID', width: 22 },
  { key: 'org_type', label: 'Organization Type', choices: types, width: 20 },
  {
    ...{ key: 'roles', label: 'Roles', choices: roles, many: true, width: 24 },
    note: 'One or more, with commas between them. Needed for a new external organization.',
  },
  { key: 'alias', label: 'Alias', width: 24 },
]

export const partnerRecords = (rows: SheetRow[]): SheetRecord[] =>
  rows.map(({ row, values, wrong }) => {
    const { roles, ...rest } = values
    const country = (values.country || '').toUpperCase()
    const bad = country.length === 2 ? [] : [{ label: 'Country', value: country }]
    const nameless = values.name || values.partner_code ? [] : [{ label: 'Legal Name', value: '' }]
    return {
      ...{ row, code: values.partner_code || values.name || '', wrong: [...wrong, ...nameless, ...bad] },
      data: { ...rest, country, ...(roles && { roles: roles.split(',') }) },
    }
  })
