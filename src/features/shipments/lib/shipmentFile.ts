// The file of a shipment as the database gives it (public.fn_shipment_file): what keeps it open, and who closed it.
type FileCode =
  ('PROCESS' | 'DECLARATIONS' | 'NOT_RECEIVED' | 'CONTAINERS') | ('BILLS' | 'REFUSED_GOODS' | 'ORDERS' | 'INCIDENTS')
type WatchCode = 'GUARANTEES' | 'GOODS_IN_CUSTODY' | 'DRAWBACK_RIGHTS' | 'SETTLEMENT_LIST'
export type ShipmentFile = {
  closed: boolean
  open: { code: FileCode; n: number; what: string }[]
  /** What Customs still watches; it does not keep this file open (docs/adr/0097) */
  customs?: { code: WatchCode; n: number; what: string }[] | null
  events: { id: number; action: 'CLOSED' | 'REOPENED'; note: string | null; day: string; by: string | null }[]
}
export const FILE_OPEN: Record<FileCode, string> = {
  PROCESS: 'Steps that are not done',
  DECLARATIONS: 'Declarations that are not released',
  NOT_RECEIVED: 'Goods that were not received at the site',
  CONTAINERS: 'Containers that were not returned',
  BILLS: 'Bills that differ from their contract',
  REFUSED_GOODS: 'Refused goods without a final decision',
  ORDERS: 'Order lines that are on hold',
  INCIDENTS: 'Goods that moved while they were on hold',
}
export const CUSTOMS_WATCHES: Record<WatchCode, string> = {
  GUARANTEES: 'Guarantees that are still bound',
  GOODS_IN_CUSTODY: 'Goods that are still in customs custody',
  DRAWBACK_RIGHTS: 'Drawback that can still be claimed',
  SETTLEMENT_LIST: 'Customs settlements that are not closed',
}
export const FILE_EVENT = { CLOSED: 'Closed', REOPENED: 'Opened again' }
