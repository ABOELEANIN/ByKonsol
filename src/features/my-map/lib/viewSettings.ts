// From how far My MAP looks at things. The Portal Super Admin changes it for everyone (Settings > MY MAP SETTINGS); the database keeps
// what differs from the standard here, and has the same limits (public.fn_map_view_save).

/** The standard (owner, 27 December 2026): levels of the close-up, per cent of one press, kilometres over what was picked */
export const STANDARD = {
  ...{ ship: 7, plane: 7, truck: 7, port: 12, airport: 12, customs: 12, site: 12, cargo: 3 },
  ...{ zoom_in: 50, zoom_out: 50, way_km: 1000, place_km: 200 },
}
export type ViewSettings = typeof STANDARD
export type ViewKey = keyof ViewSettings

const OPENS: [number, number] = [2, 25]
const KM: [number, number] = [2, 20_000]
export const LIMITS: Record<ViewKey, [least: number, most: number]> = {
  ...{ ship: OPENS, plane: OPENS, truck: OPENS, port: OPENS, airport: OPENS, customs: OPENS, site: OPENS },
  ...{ cargo: [1.5, 10], zoom_in: [10, 90], zoom_out: [10, 300], way_km: KM, place_km: KM },
}
const KEYS = Object.keys(STANDARD) as ViewKey[]

export const allowed = (key: ViewKey, value: number) => value >= LIMITS[key][0] && value <= LIMITS[key][1]

/** Every setting: what was kept, and the standard for the rest */
export function settingsOf(kept: unknown): ViewSettings {
  const now = { ...STANDARD }
  const given = (kept ?? {}) as Partial<Record<ViewKey, unknown>>
  for (const key of KEYS) {
    const value = given[key]
    if (typeof value === 'number' && allowed(key, value)) now[key] = value
  }
  return now
}

/** Only what differs from the standard is kept */
export const changed = (all: ViewSettings): Partial<ViewSettings> =>
  Object.fromEntries(KEYS.filter(key => all[key] !== STANDARD[key]).map(key => [key, all[key]]))

let view = settingsOf(null)
export const applyView = (kept: unknown) => void (view = settingsOf(kept))
export const viewNow = () => view

const KIND: Record<string, ViewKey> = {
  ...{ VESSEL: 'ship', FLIGHT: 'plane', TRUCK: 'truck' },
  ...{ PORT: 'port', AIRPORT: 'airport', CUSTOMS: 'customs' },
}
/** Where the close-up of this kind opens, and how far away it lets go and the globe comes back */
export function closeUpView({ type, kind }: { type: string; kind: string }) {
  const place = type === 'place'
  const dist = view[KIND[kind] ?? (place ? 'site' : 'truck')]
  return { dist, maxD: Math.max(place ? 18 : 12, dist * 1.5) }
}

/** Where the map goes for what was picked: the camera of the globe in km, and the zoom of the flat map that shows as much */
export function pickedView(onTheWay: boolean) {
  const km = onTheWay ? view.way_km : view.place_km
  const zoom = Math.round(6 - Math.log2(km / 1000) * 1.29)
  return { km, zoom: Math.min(14, Math.max(2, zoom)) }
}

/** What one press of + or - makes of the distance */
export const pressNearer = () => 1 - view.zoom_in / 100
export const pressFarther = () => 1 + view.zoom_out / 100
