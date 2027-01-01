// The owner's small pictures on My MAP (public/icons/v1/map). The Portal Super Admin can replace each of them in APP GRAPHICS
// SETTINGS: an uploaded picture is kept in public.app_icons as graphic-<name> and takes the place of the built-in one
// through a style property in the page head (ownIcons.ts).
// Browsers keep them for a year: a picture that is drawn again gets a file name of its own.
const FOLDER = '/icons/v1/map/'
const OWN = 'graphic-'

/** What each picture shows, as an interface text. The types of truck (truck-tmop and so on) are in loadTypes.ts. */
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
    },
  },
]

/** Pictures My MAP has no file for yet: the nearest one is shown until the Portal Super Admin uploads it. When the file is
 *  in public/, take the line away; a picture that is no type of truck goes to the list above. */
export const NEEDED_PICTURES: Record<string, { label: string; standIn: string }> = {
  'truck-trtn': { label: 'TRTN-TRAILER, TANKER', standIn: 'truck-trcl' },
  'truck-trcr': { label: 'TRCR-TRAILER, CURTAIN', standIn: 'truck-trcl' },
  'truck-trfb': { label: 'TRFB-TRAILER, FLATBED', standIn: 'truck-trop' },
  'truck-trll': { label: 'TRLL-TRAILER, LOW LOADER', standIn: 'truck-trop' },
  'truck-trrg': { label: 'TRRG-TRAILER, RIGID', standIn: 'truck-jmcl' },
  'truck-tfcl': { label: 'TFCL-TRAILER, CONTAINER', standIn: 'truck-trcl' },
}

/** The name under which an uploaded picture of My MAP is kept in public.app_icons */
export const ownGraphic = (name: string) => OWN + name
export const isGraphic = (iconName: string) => iconName.startsWith(OWN)

/** A picture of My MAP as a CSS background: the uploaded one, or else the built-in one */
export const graphicPicture = (name: string) =>
  `var(--${ownGraphic(name)},url(${FOLDER}${NEEDED_PICTURES[name]?.standIn ?? name}.webp))`
