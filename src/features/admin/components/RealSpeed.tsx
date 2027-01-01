'use client'
// Measures, in the browser of every signed-in person, how fast pages and server calls are, and reports it once when the
// page is left. Shows nothing. The numbers are on /admin/speed.
import { pageOf } from '@/features/navigation/address'
import { useEffect } from 'react'
import { useReportWebVitals } from 'next/web-vitals'
import { MAX_SAMPLES, METRICS, callName, pagePattern, wholeValue, type Sample } from '../lib/realSpeed'

let samples: Sample[] = []

function add(kind: Sample['kind'], name: string, metric: string, raw: number) {
  const value = wholeValue(metric, raw)
  if (value !== null && samples.length < MAX_SAMPLES) samples.push({ kind, name, metric, value })
}

function send() {
  if (!samples.length) return
  // sendBeacon still works while the page closes; when it is refused (offline, queue full) the numbers are dropped
  navigator.sendBeacon?.('/api/speed', JSON.stringify({ samples }))
  samples = []
}

// The page a measurement belongs to is the one that was loaded, also after moving on inside the app
const landed = typeof location === 'undefined' ? '/' : pagePattern(pageOf(location.pathname))
const reportVital = (m: { name: string; value: number }) => {
  if ((METRICS as readonly string[]).includes(m.name))
    add('page', m.name === 'INP' || m.name === 'CLS' ? pagePattern(pageOf(location.pathname)) : landed, m.name, m.value)
}

export default function RealSpeed() {
  useReportWebVitals(reportVital)
  useEffect(() => {
    const db = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost').origin
    let calls: PerformanceObserver | null = null
    try {
      calls = new PerformanceObserver(list => {
        for (const e of list.getEntries() as PerformanceResourceTiming[]) {
          if (e.initiatorType !== 'fetch' && e.initiatorType !== 'xmlhttprequest') continue
          const name = callName(e.name, location.origin, db)
          if (name) add('api', name, 'TIME', e.duration)
        }
      })
      calls.observe({ type: 'resource', buffered: true })
    } catch {
      // an old browser without this measurement: the page works as usual
    }
    // after the other listeners of this event, which finish the last page measures
    const leave = () => document.visibilityState === 'hidden' && setTimeout(send, 0)
    document.addEventListener('visibilitychange', leave)
    window.addEventListener('pagehide', send)
    return () => {
      calls?.disconnect()
      document.removeEventListener('visibilitychange', leave)
      window.removeEventListener('pagehide', send)
    }
  }, [])
  return null
}
