import { vi } from 'vitest'
import type { Vehicles } from '@/shared/lib/vehicles'

/** What public.fn_vehicles answers, with one vehicle of each class */
export const VEHICLES: Vehicles = {
  classes: [
    { code: 'PU', name: 'Pickup truck', modes: ['DOMT', 'IFTL', 'IGRP'] },
    { code: 'VN', name: 'Cargo van', modes: ['DEXP', 'DOMT', 'FEXP', 'IFTL', 'IGRP'] },
    { code: 'RT', name: 'Rigid truck', modes: ['DOMT', 'IFTL', 'IGRP'] },
    { code: 'TR', name: 'Trailer', modes: ['DOMT', 'IFTL', 'IGRP'] },
    { code: 'TU', name: 'Tractor unit', modes: [] },
    { code: 'CN', name: 'Container', modes: ['OCNS', 'OFCL'] },
    { code: 'UL', name: 'Unit load device', modes: ['ACAO'] },
  ],
  families: [
    { code: 'CNDY', name: 'Dry freight' },
    { code: 'CNOP', name: 'Open top and hardtop' },
    { code: 'PUEG', name: 'Egypt pickup' },
    { code: 'RTEG', name: 'Egypt rigid' },
    { code: 'TRGC', name: 'General cargo' },
    { code: 'TUST', name: 'Standard tractor' },
    { code: 'ULC', name: 'Aircraft container' },
    { code: 'VNSV', name: 'Service van' },
  ],
  vehicles: [
    {
      ...{ code: 'CNDYGP', name: 'Dry freight', use: 'End doors', find: 'dry freight' },
      variants: [
        { end: '20ST', name: '20 ft standard', drive: '22G1', kg: 28130, m3: 33.2, size: [590, 235.2, 239.5] },
        { end: '40HC', name: '40 ft high cube', drive: '45G1', kg: 28600, m3: 76.3, size: [1203.2, 235, 270] },
      ],
    },
    {
      ...{ code: 'CNOPOT', name: 'Open top', use: 'End and roof', find: 'open top' },
      variants: [{ end: '20ST', name: '20 ft standard' }],
    },
    {
      ...{ code: 'ULCAKE', name: 'Aircraft container', use: 'LD-3', find: 'aircraft container' },
      variants: [{ end: 'LDQA', name: 'Lower deck, Qantas', kg: 1515, m3: 4.3, base: [156.2, 153.4] }],
    },
    {
      ...{ code: 'PUEGTM', name: 'Tomnaya pickup', use: 'City goods', find: 'tmn tomnaya pickup تمناية' },
      variants: [{ end: 'SC42', name: 'Single cab', drive: '4×2', kg: 750, size: [160, 100, null] }],
    },
    {
      ...{ code: 'RTEGJM', name: 'Jumbo', use: null, find: 'jumbo جامبو' },
      variants: [
        { end: 'DY42', name: 'Day cab', drive: '4×2', kg: 3000, size: [400, 200, 200] },
        { end: 'XC42', name: 'Extended cab', drive: 'Unspecified' },
      ],
    },
    {
      ...{ code: 'TRGCDS', name: 'Dropside semi-trailer', use: 'Steel', find: 'dropside semi-trailer' },
      variants: [
        { end: 'AX02', name: 'Two axles', kg: 20000, size: [1360, 245, null] },
        { end: 'AX03', name: 'Three axles', kg: 27000, size: [1360, 245, null] },
      ],
    },
    {
      ...{ code: 'TUSTDC', name: 'Tractor', use: null, find: 'tractor' },
      variants: [{ end: 'DY42', name: 'Day cab' }],
    },
    {
      ...{ code: 'VNSVCR', name: 'Courier van', use: 'Parcels', find: 'courier van' },
      variants: [{ end: 'L1H1', name: 'Length 1 / Roof 1', kg: 600, size: [200, 150, 130] }],
    },
  ],
}

const WORDS = { CN: 'CONTAINER', UL: 'ULD' } as Record<string, string>
/** Opens the window of the vehicles, containers or ULDs, finds one by its code and chooses it, with a variant if it is not the first */
export async function chooseVehicle(
  page: { press: (text: string) => Promise<void>; fill: (label: string, value: string) => Promise<void> },
  code: string,
  end?: string,
) {
  const word = WORDS[code.slice(0, 2)] ?? 'VEHICLE'
  await page.press(`+ CHOOSE A ${word}`)
  await vi.waitFor(() => page.fill('SEARCH', code))
  const { name, use } = VEHICLES.vehicles.find(v => v.code === code)!
  await page.press(`${code}${name}${use ?? ''}`)
  if (end) await page.fill(word === 'CONTAINER' ? 'SIZE' : 'CAB, SIZE OR AXLES', end)
  await page.press(`CHOOSE THIS ${word}`)
}
