// Where an organization or one of its sites is: the mainland, or a zone with its name (docs/adr/0084).
export type Place = { area: string; zone: string }

export const inZone = (area: string) => area !== '' && area !== 'DOMESTIC'
/** A zone also has a name */
export const placeGiven = ({ area, zone }: Place) => area !== '' && (!inZone(area) || zone.trim() !== '')

type Saved = { area: string | null; zone: string | null }
export const placeOf = (saved: Saved): Place => ({ area: saved.area ?? '', zone: saved.zone ?? '' })
/** The name of a zone goes with the zone */
export const withArea = (place: Place, area: string): Place => ({ area, zone: inZone(area) ? place.zone : '' })
export const samePlace = (a: Place, b: Place) => a.area === b.area && a.zone.trim() === b.zone.trim()
