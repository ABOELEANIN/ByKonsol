// Intel: couriers and the live status of a parcel, for the card COURIER of a shipment. Its own entry, so that the page of a
// shipment does not load the screens of container tracking. The live status is for Portal Admins and comes only when shown.
import dynamic from 'next/dynamic'

export const ParcelStatus = dynamic(() => import('./components/ParcelStatus').then(m => m.ParcelStatus))
export { COURIERS, courierOf, trackingPage } from './lib/couriers'
