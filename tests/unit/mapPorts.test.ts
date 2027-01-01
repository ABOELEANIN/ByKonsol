import { describe, expect, it } from 'vitest'
import { kindOf, kindsOf, switched } from '@/features/my-map/lib/portKinds'
import { closeUpKind, coordinates, countryName, functionsOf, servicesOf, sizeOf } from '@/features/my-map/lib/portWords'
import type { PortDetail } from '@/features/my-map/lib/map-helpers'
import type { W3Port } from '@/features/my-map/lib/w3-types'

const port = (kind: string): W3Port => ({ code: 'X' + kind, name: kind, kind, lat: 1, lon: 2 }) as W3Port
const detail = (more: Partial<PortDetail>) => more as PortDetail

describe('kinds of ports on My MAP', () => {
  it('lists only the kinds a country has, always in the same order', () => {
    expect(kindsOf([port('B'), port('S'), port('S')]).map(k => k.name)).toEqual(['Sea port', 'Border crossing'])
    expect(kindsOf([])).toEqual([])
  })

  it('names an unknown kind as a terminal and never writes in white', () => {
    expect(kindOf('A')).toEqual({ name: 'Airport', color: '#16A34A' })
    expect(kindOf('?').name).toBe('Multimodal terminal')
    expect(kindOf('D')).toEqual({ name: 'Dry port', color: '#64748B' })
  })

  it('switches one kind and knows when all are shown again', () => {
    expect(switched(['S', 'A', 'B'], null, 'A')).toEqual(['S', 'B'])
    expect(switched(['S', 'A', 'B'], ['S', 'B'], 'A')).toBeNull()
    expect(switched(['S', 'A'], [], 'S')).toEqual(['S'])
    // a kind of another country does not count
    expect(switched(['S', 'A'], ['S', 'W'], 'S')).toEqual([])
  })
})

describe('words about a port', () => {
  it('shows each known function once', () => {
    expect(functionsOf(detail({ types: 'Road border; Road border (local code); Something; Airport' }))).toEqual([
      'Road border',
      'Airport',
    ])
    expect(functionsOf(null)).toEqual([])
  })

  it('shows services and sizes it knows', () => {
    expect(servicesOf(detail({ svc: ['fcl', 'xyz', 'rfc'] }))).toEqual(['Full containers (OFCL)', 'Reefer containers'])
    expect(servicesOf(null)).toEqual([])
    expect(sizeOf(detail({ size: 'Very Small' }))).toBe('Very small')
    expect(sizeOf(detail({ size: 'huge' }))).toBe('')
  })

  it('names the country, or keeps the stored name', () => {
    expect(countryName('EG', 'x')).toBe('Egypt')
    expect(countryName('not a code', 'Stored')).toBe('Stored')
    expect(countryName('', null)).toBe('')
  })

  it('writes south and west as letters', () => {
    expect(coordinates(31.2, 29.9)).toBe('31.2000° N, 29.9000° E')
    expect(coordinates(-1.5, -70)).toBe('1.5000° S, 70.0000° W')
  })

  it('draws the close-up of the right kind of place', () => {
    expect(['S', 'W', 'A', 'B', 'D', 'M'].map(closeUpKind)).toEqual([
      ...['PORT', 'PORT', 'AIRPORT', 'CUSTOMS', 'WAREHOUSE', 'WAREHOUSE'],
    ])
  })
})
