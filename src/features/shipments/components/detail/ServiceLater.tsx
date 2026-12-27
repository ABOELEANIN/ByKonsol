'use client'
import dynamic from 'next/dynamic'

/** ServiceCard, loaded in the browser after the rest of the page: the names of the services are in the language of the reader, which the server does not know */
export default dynamic(() => import('./ServiceCard'), { ssr: false })
