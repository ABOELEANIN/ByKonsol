'use client'
import { useEffect, useState } from 'react'
import { dayText, momentText, setOffice, setZone } from '@/shared/lib/when'

/** Tells the browser the time zone of the person, and the one of the organization, which says what day it is in a record. It stands before everything that shows a date. */
export function TimeZone({ zone, office }: { zone: string | null; office: string | null }) {
  // on the server the module is shared by everybody, so it never holds the zone of one person
  if (typeof window !== 'undefined') {
    setZone(zone)
    setOffice(office)
  }
  return null
}

/** A date on a page made on the server, which does not know the zone and language: it comes once the page is open */
type WhenProps = {
  at: string | null | undefined
  /** Without the hour */
  day?: boolean
  lang?: string
  how?: Intl.DateTimeFormatOptions
}
export function When({ at, day, lang, how }: WhenProps) {
  const [here, setHere] = useState(false)
  useEffect(() => setHere(true), [])
  return <>{here ? (at ? (day ? dayText : momentText)(at, lang, how) : '—') : ''}</>
}
