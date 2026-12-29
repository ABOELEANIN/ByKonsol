'use client'
import dynamic from 'next/dynamic'

/** CourierCard, loaded after the rest of the page: its boxes would make the page of a shipment too heavy */
export default dynamic(() => import('./CourierCard'))
