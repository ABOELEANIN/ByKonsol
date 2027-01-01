'use client'
import dynamic from 'next/dynamic'

/** CapacityLine, loaded after the rest of the page: the page of a shipment has a weight limit */
export default dynamic(() => import('./CapacityLine').then(m => m.CapacityLine))
