'use client'
import dynamic from 'next/dynamic'

/** ScenarioLine, loaded after the rest of the page: the page of a shipment has a weight limit */
export default dynamic(() => import('./ScenarioLine').then(m => m.ScenarioLine))
