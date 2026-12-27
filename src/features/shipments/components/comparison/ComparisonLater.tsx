'use client'
import dynamic from 'next/dynamic'

/** ComparisonForm, loaded in the browser: the names of the services are in the language of the reader, which the server does not know */
export default dynamic(() => import('./ComparisonForm'), { ssr: false })
