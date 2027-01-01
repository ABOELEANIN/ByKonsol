'use client'
import dynamic from 'next/dynamic'

/** TabTables, loaded after the rest of the page: its lists would make the page of a shipment too heavy */
export default dynamic(() => import('./TabTables'))
