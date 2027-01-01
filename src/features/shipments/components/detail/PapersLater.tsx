'use client'
import dynamic from 'next/dynamic'

/** PapersCard, loaded after the rest of the page: its papers would make the page of a shipment too heavy */
export default dynamic(() => import('./PapersCard'))
