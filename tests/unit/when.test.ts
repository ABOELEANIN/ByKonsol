import { afterEach, describe, expect, it, vi } from 'vitest'
import { zoneChoices, zonesOf } from '@/features/account/lib/zone'
import { fmtDate } from '@/features/my-map/lib/mapLib'
import { todayIso } from '@/shared/lib/format'
import { dayText, fromBox, hourText, isoDay, isoMinute, momentText, setOffice, setZone, toBox } from '@/shared/lib/when'
import { offsetText, zoneNow } from '@/shared/lib/zones'

const AT = '2026-12-30T23:30:00+00:00'
const how = { dateStyle: 'medium', timeStyle: 'short' } as const
afterEach(() => {
  setZone(null)
  setOffice(null)
})

describe('dates in the time zone of the person', () => {
  it('shows one moment in the zone that was chosen, else in the one of the device', () => {
    expect([zoneNow(), momentText(AT, 'en-GB', how)]).toEqual(['Africa/Cairo', '31 Dec 2026, 01:30'])
    setZone('Asia/Shanghai')
    expect(momentText(AT, 'en-GB', how)).toBe('31 Dec 2026, 07:30')
    expect(hourText(AT, 'en-GB', { timeStyle: 'short' })).toBe('07:30')
    setZone('America/New_York')
    expect([momentText(AT, 'en-GB', how), dayText(AT, 'en-GB')]).toEqual(['30 Dec 2026, 18:30', '30/12/2026'])
    expect([isoDay(AT), isoMinute(AT), isoDay(null), isoMinute(null)]).toEqual([
      '2026-12-30',
      '2026-12-30 18:30',
      '',
      '',
    ])
  })
  it('is written in the language of the page; an English page leaves it to the device', () => {
    vi.stubGlobal('document', { documentElement: { lang: 'fr' } })
    expect(dayText(AT, undefined, { dateStyle: 'medium' })).toBe('31 déc. 2026')
    expect(dayText(AT, 'de', { dateStyle: 'medium' })).toBe('31.12.2026')
    vi.stubGlobal('document', { documentElement: { lang: 'en' } })
    expect(momentText(AT, undefined, how)).toBe(
      new Date(AT).toLocaleString(undefined, { ...how, timeZone: 'Africa/Cairo' }),
    )
    vi.unstubAllGlobals()
  })
  it('keeps the zone of a place when it is given', () => {
    setZone('America/New_York')
    expect(momentText(AT, 'en-GB', { ...how, timeZone: 'Asia/Dubai' })).toBe('31 Dec 2026, 03:30')
  })
  it('shows a day without an hour as the same day for everybody', () => {
    for (const zone of ['America/Los_Angeles', 'Africa/Cairo', 'Pacific/Auckland']) {
      setZone(zone)
      for (const day of [
        '2026-12-31',
        '2026-12-31T00:00:00+00:00',
        '2026-12-31T00:00:00Z',
        '2026-12-31T00:00:00.000Z',
      ]) {
        expect(dayText(day, 'en-GB')).toBe('31/12/2026')
        expect(isoDay(day)).toBe('2026-12-31')
        expect(fmtDate(day)).toBe('Dec 31')
      }
    }
  })
  it('does not take a zone the browser does not know', () => {
    setZone('Mars/Olympus')
    expect(zoneNow()).toBe('Africa/Cairo')
  })
  it('saves what was typed as the same moment, wherever the person is', () => {
    for (const zone of ['America/New_York', 'Asia/Kolkata', 'Asia/Kathmandu', 'Africa/Cairo', 'UTC']) {
      setZone(zone)
      for (const at of ['2026-01-02T03:04:00.000Z', '2026-07-02T21:04:00.000Z']) expect(fromBox(toBox(at))).toBe(at)
    }
    setZone('America/New_York')
    expect(fromBox('2026-12-30T18:30')).toBe('2026-12-30T23:30:00.000Z')
    expect([fromBox(''), toBox(null), toBox('nothing')]).toEqual(['', '', ''])
  })
  it('is right in the hours around the change to summer time and back', () => {
    setZone('America/New_York') // 8 March 2026 at 02:00 and 1 November 2026 at 02:00
    expect(fromBox('2026-03-08T01:59')).toBe('2026-03-08T06:59:00.000Z')
    expect(fromBox('2026-03-08T03:01')).toBe('2026-03-08T07:01:00.000Z')
    expect(fromBox('2026-11-01T00:30')).toBe('2026-11-01T04:30:00.000Z')
    expect(fromBox('2026-11-01T03:00')).toBe('2026-11-01T08:00:00.000Z')
  })
  it('takes today from the organization and not from the own choice, else from world time as the database does', () => {
    vi.useFakeTimers()
    vi.setSystemTime(Date.parse('2026-12-31T23:28:00Z'))
    setZone('Pacific/Pago_Pago')
    expect(todayIso()).toBe('2026-12-31')
    setOffice('Africa/Cairo')
    expect([todayIso(), isoDay(new Date())]).toEqual(['2027-01-01', '2026-12-31'])
    vi.useRealTimers()
  })
})

describe('the choice of a time zone', () => {
  it('counts before the one of the country', () => {
    expect(zonesOf({ own: 'Asia/Dubai', country: 'Africa/Cairo' })).toEqual({
      zone: 'Asia/Dubai',
      office: 'Africa/Cairo',
    })
    expect(zonesOf({ own: null, country: 'Africa/Cairo' })).toEqual({ zone: 'Africa/Cairo', office: 'Africa/Cairo' })
    expect(zonesOf(null)).toEqual({ zone: null, office: null })
  })
  it('lists every zone with its distance from world time, also the one of the country', () => {
    const list = zoneChoices({ own: null, country: 'Asia/Kolkata' }, Date.parse('2026-12-30T12:00:00Z'))
    const label = (zone: string) => list.find(z => z.value === zone)?.label
    expect(label('Africa/Cairo')).toBe('Africa/Cairo · UTC+02:00')
    expect(label('Asia/Kolkata')).toBe('Asia/Kolkata · UTC+05:30')
    expect(label('UTC')).toBe('UTC · UTC+00:00')
    expect(offsetText('America/St_Johns', Date.parse('2026-12-30T12:00:00Z'))).toBe('UTC-03:30')
  })
})
