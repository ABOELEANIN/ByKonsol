'use client'
import dynamic from 'next/dynamic'

/** Booking, loaded in the browser: its boxes show the time of the reader, which the server does not know */
export default dynamic(() => import('./Booking'), { ssr: false })
