// Which picture shows a container or a unit load device of an aircraft (ULD), by its code in Master Data. Containers have one
// set of pictures for each base code and length: CNDYGP-45HC is container-cndygp-45. ULDs have one for each type: ULCAKE-LDQA
// is uld-ulcake. What has no pictures of its own yet shows the nearest ones (docs/adr/0125).
import { vehicleFile } from './vehiclePictures'

/** The pictures that came first and keep their names; 40 ft dry freight has two, by its height */
const FIRST: Record<string, string> = {
  'cndygp-20': '20gp',
  'cndygp-40': '40gp',
  'cnclrf-20': '20rf',
  'cnclrf-40': '40rf',
  'cnopot-20': '20ot',
  'cnopot-40': '40ot',
  'cnflfr-20': '20fr',
  'cnflfr-40': '40fr',
  'cntklq-20': '20tk',
}
/** The containers that have pictures of their own beside these: the six letters, then the lengths in feet. New pictures of the
 *  owner: add their letters here and in ULDS. */
const CONTAINERS: Record<string, string> = {
  cnacdd: '20',
  cnacso: '20 40',
  cnbkdr: '20',
  cnbkpw: '20 30 45',
  cndydm: '53',
  cndygp: '10 45',
  cndypw: '45',
  cndyvt: '20',
  cnflpl: '20 40',
  cnopht: '20 40',
  cntkgs: '20',
}
/** The ULDs that have pictures, by the letters after UL */
const ULDS = [
  ...['caaf', 'caak', 'caap', 'caav', 'caay', 'cabb', 'cabz', 'cake'],
  ...['cakh', 'calf', 'cama', 'camd', 'camf', 'camp', 'cqaf', 'cqak'],
  ...['cqay', 'cqke', 'cqkh', 'cqlf', 'cqmf', 'ppag', 'ppbj', 'ppga'],
  ...['ppkc', 'ppla', 'ppmc', 'ppra', 'ppyb', 'trap', 'trkn', 'trlp'],
]
/** The nearest kind for the families of containers: cooled, open at the top, flat, tank. All others are closed. */
const KINDS: Record<string, string> = { cl: 'rf', op: 'ot', fl: 'fr', tk: 'tk' }
/** ULDs that look like another one */
const SAME: Record<string, string> = { ulclak: 'ulcaak', ulclay: 'ulcaay', ulppgf: 'ulppga' }

const CONTAINER = /^(CN[A-Z]{4})-(\d\d)([A-Z0-9]{2})$/i
const ULD = /^UL[A-Z]{4}$/i

/** Every container and ULD whose pictures come with the app under the name of its code */
export const drawnUnits = (): UnitName[] => [
  ...Object.entries(CONTAINERS).flatMap(([base, all]) =>
    all.split(' ').map((feet): UnitName => `container-${base}-${feet}`),
  ),
  ...ULDS.map((type): UnitName => `uld-ul${type}`),
]

/** The length of a container in feet, from CNDYGP-45HC or 45HC; 0 when the code does not say it */
export function feetOf(code: string | null | undefined): number {
  const size = (code ?? '').replace(/^CN[A-Z]{4}-/i, '')
  return +(/^(\d\d)[A-Z0-9]{2}$/i.exec(size)?.[1] ?? 0)
}

export type UnitName = `container-${string}` | `uld-${string}`
function containerName(base: string, feet: string, end: string): UnitName {
  const kind = `${base}-${feet}`
  return `container-${kind + end === 'cndygp-40hc' ? '40hc' : (FIRST[kind] ?? kind)}`
}
/** The name under which the pictures of a container or ULD are kept, also the ones the Portal Super Admin uploads */
export function unitName(code: string | null | undefined): UnitName | undefined {
  const small = (code ?? '').toLowerCase()
  const container = CONTAINER.exec(small)
  if (container) return containerName(container[1], container[2], container[3])
  const [uld, side = 'main'] = small.split('-', 2)
  return ULD.test(uld) && /^[a-z0-9]{4}$/.test(side) ? `uld-${SAME[uld] ?? uld}` : undefined
}

/** The nearest picture there is for a container without one: its kind, and 20 or 40 ft */
function nearest(base: string, feet: number) {
  const kind = KINDS[base.slice(2, 4)] ?? (feet < 40 ? 'gp' : 'hc')
  return `container-${feet < 40 || kind === 'tk' ? 20 : 40}${kind}`
}

/** The file that shows a vehicle, a container or a ULD, by the name of its picture; every other name is a file itself */
export function pictureFile(name: string): string {
  if (name.startsWith('uld-')) return ULDS.includes(name.slice(6)) ? name : 'mode-afr'
  const [, base, feet] = /^container-(cn[a-z]{4})-(\d\d)$/.exec(name) ?? []
  if (base) return CONTAINERS[base]?.includes(feet) ? name : nearest(base, +feet)
  return (name.startsWith('truck-') && vehicleFile(name.slice(6))) || name
}
