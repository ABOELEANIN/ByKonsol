import { expect, it, vi } from 'vitest'

const warmPoints = vi.hoisted(() => vi.fn())
vi.mock('@/infra/cache/mapcache', () => ({ warmPoints, warmCountry: vi.fn() }))
import { MapSource } from '@/features/my-map/lib/mapSource'

// The call was lost once, when the drawn 3D view was removed (21 Dec 2026).
it('fetches the pictures around every shipment and place ahead', async () => {
  const at = (key: string, lat: number, lon: number) => ({
    key,
    lat,
    lon,
    name: key,
    kind: 'VESSEL',
    color: '',
    active: true,
  })
  const map = new MapSource(null, () => {})
  map.setData([at('ship', 31.2, 29.9)] as never, [at('port', 51.9, 4.1)] as never, '')
  await vi.waitFor(() => expect(warmPoints).toHaveBeenCalledOnce())
  expect(warmPoints.mock.calls[0][0].map((p: { key: string }) => p.key)).toEqual(['ship', 'port'])
})
