'use client'
import dynamic from 'next/dynamic'

/** LoadCard, loaded after the rest of the page: its tables of rates would make the page of a shipment too heavy */
export default dynamic(() => import('./LoadCard'))
