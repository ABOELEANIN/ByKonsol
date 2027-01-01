// The owner's small pictures on My MAP (public/icons/v1/map). The Portal Super Admin can replace each of them in APP GRAPHICS
// SETTINGS: an uploaded picture is kept in public.app_icons as graphic-<name> and takes the place of the built-in one
// through a style property in the page head (ownIcons.ts).
// Browsers keep them for a year: a picture that is drawn again gets a file name of its own.
const FOLDER = '/icons/v1/map/'
const OWN = 'graphic-'

/** What each picture shows, as an interface text */
export const MAP_PICTURES: { title: string; pictures: Record<string, string> }[] = [
  {
    title: 'Ports and places',
    pictures: {
      'pin-sea-port': 'Sea port',
      'pin-airport': 'Airport',
      'pin-dry-port': 'Dry port',
      'pin-waterway': 'Inland waterway',
      'pin-multimodal': 'Multimodal terminal',
      'pin-border': 'Border crossing',
      'pin-customs': 'Customs',
      'pin-factory': 'Factory',
      'pin-free-zone': 'Free Zone',
      'pin-warehouse': 'Warehouse',
      'pin-office': 'Office',
      'pin-port-of-loading': 'Port of loading (POL)',
      'pin-port-of-discharge': 'Port of discharge (POD)',
      'pin-port-of-filing': 'Port of filing (POF)',
    },
  },
  {
    title: 'Ships, planes and trucks',
    pictures: {
      'ship-container': 'Container ship',
      'ship-bulk': 'Bulk carrier',
      'ship-tanker': 'Tanker',
      'ship-roro': 'Ro-ro ship',
      plane: 'Flight',
      truck: 'Truck',
      'truck-tmn': 'TMOP-TOMNYA, OPEN',
      'truck-dbb': 'DBOP-DABABA, OPEN',
      'truck-jmb': 'JMOP-JUMBO TRUCK, OPEN',
      'truck-tro': 'TROP-TRAILER, OPEN',
      'truck-t45': 'TRCL-TRAILER, CLOSED',
      'van-courier': 'DEX-COURIER VAN',
    },
  },
]

/** Pictures My MAP has no file for yet: the nearest one is shown until the Portal Super Admin uploads it. When the file is
 *  in public/, move the line to the list above. */
export const NEEDED_PICTURES: Record<string, { label: string; standIn: string }> = {
  'truck-tmcl': { label: 'Tomnya, closed', standIn: 'truck-tmn' },
  'truck-tmrf': { label: 'Tomnya, refrigerated', standIn: 'truck-tmn' },
  'truck-dbcl': { label: 'Dababa, closed', standIn: 'truck-dbb' },
  'truck-dbrf': { label: 'Dababa, refrigerated', standIn: 'truck-dbb' },
  'truck-jmcl': { label: 'Jumbo truck, closed', standIn: 'truck-jmb' },
  'truck-jmrf': { label: 'Jumbo truck, refrigerated', standIn: 'truck-jmb' },
  'truck-trrf': { label: 'Trailer, refrigerated', standIn: 'truck-t45' },
}

/** The name under which an uploaded picture of My MAP is kept in public.app_icons */
export const ownGraphic = (name: string) => OWN + name
export const isGraphic = (iconName: string) => iconName.startsWith(OWN)

/** A picture of My MAP as a CSS background: the uploaded one, or else the built-in one */
export const graphicPicture = (name: string) =>
  `var(--${ownGraphic(name)},url(${FOLDER}${NEEDED_PICTURES[name]?.standIn ?? name}.webp))`
