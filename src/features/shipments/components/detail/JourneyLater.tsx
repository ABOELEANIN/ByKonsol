'use client'
import dynamic from 'next/dynamic'

/** JourneyCard, loaded after the rest of the page: its boxes would make the page of a shipment too heavy */
export default dynamic(() => import('./JourneyCard'))
