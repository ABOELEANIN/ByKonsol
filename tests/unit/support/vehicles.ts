import { vi } from 'vitest'
import type { Vehicles } from '@/shared/lib/vehicles'

/** What public.fn_vehicles answers, with one vehicle of each class */
export const VEHICLES: Vehicles = {
  classes: [
    { code: 'PU', name: 'Pickup truck', modes: ['DOM', 'FTL', 'GRP'] },
    { code: 'VN', name: 'Cargo van', modes: ['DEX', 'DOM', 'FEX', 'FTL', 'GRP'] },
    { code: 'RT', name: 'Rigid truck', modes: ['DOM', 'FTL', 'GRP'] },
    { code: 'TR', name: 'Trailer', modes: ['DOM', 'FTL', 'GRP'] },
    { code: 'TU', name: 'Tractor unit', modes: [] },
  ],
  families: [
    { code: 'PUEG', name: 'Egypt pickup' },
    { code: 'RTEG', name: 'Egypt rigid' },
    { code: 'TRGC', name: 'General cargo' },
    { code: 'TUST', name: 'Standard tractor' },
    { code: 'VNSV', name: 'Service van' },
  ],
  vehicles: [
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

/** Opens the window of the vehicles, finds one by its code and chooses it */
export async function chooseVehicle(
  page: { press: (text: string) => Promise<void>; fill: (label: string, value: string) => Promise<void> },
  code: string,
) {
  await page.press('+ CHOOSE A VEHICLE')
  await vi.waitFor(() => page.fill('SEARCH', code))
  const { name, use } = VEHICLES.vehicles.find(v => v.code === code)!
  await page.press(`${code}${name}${use ?? ''}`)
  await page.press('CHOOSE THIS VEHICLE')
}
