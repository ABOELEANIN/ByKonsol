// The file of a shipment as the database gives it (public.fn_shipment_file): what keeps it open, and who closed it.
type FileCode =
  ('PROCESS' | 'DECLARATIONS' | 'NOT_RECEIVED' | 'CONTAINERS') | ('BILLS' | 'SETTLEMENTS' | 'REFUSED_GOODS')
export type ShipmentFile = {
  closed: boolean
  open: { code: FileCode; n: number; what: string }[]
  events: { id: number; action: 'CLOSED' | 'REOPENED'; note: string | null; day: string; by: string | null }[]
}
export const FILE_OPEN: Record<FileCode, string> = {
  PROCESS: 'Steps that are not done',
  DECLARATIONS: 'Declarations that are not released',
  NOT_RECEIVED: 'Goods that were not received at the site',
  CONTAINERS: 'Containers that were not returned',
  BILLS: 'Bills that differ from their contract',
  SETTLEMENTS: 'Customs settlements that are not closed',
  REFUSED_GOODS: 'Refused goods without a final decision',
}
export const FILE_EVENT = { CLOSED: 'Closed', REOPENED: 'Opened again' }
