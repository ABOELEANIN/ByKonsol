'use client'
import dynamic from 'next/dynamic'

/** PlanCard, loaded after the rest of the page: its boxes and lists would make the page of a shipment too heavy */
export default dynamic(() => import('./PlanCard'))
