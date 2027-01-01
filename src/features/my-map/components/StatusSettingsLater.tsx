'use client'
import dynamic from 'next/dynamic'

/** StatusSettings, loaded after the rest of the page: with every card of SETTINGS in it the page would be too heavy */
export default dynamic(() => import('./StatusSettings'))
