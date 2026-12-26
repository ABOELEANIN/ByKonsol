'use client'
import dynamic from 'next/dynamic'

/** GoodsCard, loaded after the rest of the page: the tables and steps would make the page of a shipment too heavy */
export default dynamic(() => import('./GoodsCard'))
