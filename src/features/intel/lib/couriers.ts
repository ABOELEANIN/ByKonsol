/** Couriers of a shipment: the tracking page of each and its number at 17TRACK. Codes as in public.fn_shipment_courier_save. */
type Courier = { code: string; name: string; track17?: number; page?: string }

export const COURIERS: Courier[] = [
  {
    code: 'DHL',
    name: 'DHL Express',
    track17: 100001,
    page: 'https://www.dhl.com/global-en/home/tracking.html?tracking-id=',
  },
  { code: 'FEDEX', name: 'FedEx', track17: 100003, page: 'https://www.fedex.com/fedextrack/?trknbr=' },
  { code: 'UPS', name: 'UPS', track17: 100002, page: 'https://www.ups.com/track?tracknum=' },
  {
    code: 'ARAMEX',
    name: 'Aramex',
    track17: 100006,
    page: 'https://www.aramex.com/us/en/track/results?ShipmentNumber=',
  },
  { code: 'EGYPTPOST', name: 'Egypt Post', track17: 5021 },
  { code: 'BOSTA', name: 'Bosta', track17: 100487 },
  { code: 'SMSA', name: 'SMSA Express', track17: 100034 },
  { code: 'TNT', name: 'TNT', track17: 100004 },
  { code: 'OTHER', name: 'Another courier' },
]
export const courierOf = (code: string | null) => COURIERS.find(c => c.code === code)

/** The page where anybody can see the parcel: of the courier itself, else the public page of 17TRACK. */
export const trackingPage = (code: string, number: string) =>
  (courierOf(code)?.page ?? 'https://t.17track.net/en#nums=') + encodeURIComponent(number)

export const parcelNo = (typed: string) => typed.replace(/\s/g, '').toUpperCase()
export const isParcelNo = (no: string) => /^[A-Z0-9-]{5,50}$/.test(no)
