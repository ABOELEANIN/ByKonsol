'use client'
import dynamic from 'next/dynamic'

/** ExportChancesCard, loaded after the rest of the page, which is heavy enough without it */
export default dynamic(() => import('./ExportChancesCard'))
