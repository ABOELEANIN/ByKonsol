// What APP GRAPHICS SETTINGS lists: every picture of the app that is not an icon, in groups.
import { graphicPicture, MAP_PICTURES, NEEDED_PICTURES, ownGraphic } from '@/shared/lib/mapPictures'
import { unitModel } from '@/shared/lib/unitModels'
import type { Vehicles } from '@/shared/lib/vehicles'
import { ALSO, FLAGS, LOGOS, MODELS } from './graphicFiles'
import type { Group } from './groups'
import { isContainerOrUld, libraryVehicles, vehicleGroups, type LibraryVehicle } from './vehicleGroups'

/** `label` is an interface text, `country` the code of a flag, `own` the name under which an uploaded picture is kept
 *  (without it the graphic comes with the app), `file` what DOWNLOAD gives (none while it is missing). `picture` is a CSS background. */
export type Graphic = {
  name: string
  label?: string
  country?: string
  /** A vehicle goes by its code and description */
  vehicle?: LibraryVehicle
  own?: string
  file?: string
  picture: string
  wide?: boolean
  /** The app has no picture yet: a near one is shown */
  needed?: boolean
}

const model = (name: string): Graphic => ({
  name,
  file: `/models/v1/${name}.glb`,
  picture: `url(/models/v1/pictures/${name}.webp)`,
})

const ofMap = (name: string, label?: string): Graphic => ({
  ...{ name, label, own: ownGraphic(name), file: `/icons/v1/map/${name}.webp`, picture: graphicPicture(name) },
})
const needed = Object.entries(NEEDED_PICTURES).map(([name, { label }]) => ({
  ...ofMap(name, label),
  file: undefined,
  needed: true,
}))

/** `uploaded` tells whether the Portal Super Admin gave a picture of his own: then it is no longer missing. */
export function graphicGroups(uploaded: (own: string) => boolean, all: Vehicles | null = null): Group<Graphic>[] {
  const list = libraryVehicles(all)
  // a container or ULD travels in something: it has no picture on the map
  const onMap = list
    .filter(v => !isContainerOrUld(v))
    .map((v): Graphic => {
      const needed = !v.drawn && !uploaded(ownGraphic(v.name))
      return { ...ofMap(v.name), vehicle: v, needed, ...(v.drawn ? {} : { file: undefined }) }
    })
  const models = list
    .filter(v => v.drawn)
    .map((v): Graphic => ({ ...model(unitModel(v.name)), name: v.name, vehicle: v }))
  const shown = new Set(list.map(v => unitModel(v.name)))
  const inClasses = (items: Graphic[]) => vehicleGroups(all, items, g => g.vehicle!)
  return [
    {
      title: 'GRAPHICS NEEDED',
      hint: 'These places have no picture of their own yet. New pages are added here as the app grows. Until you upload a picture, the nearest icon or a simple sign is shown.',
      items: [...needed.filter(g => !uploaded(g.own!)), ...onMap.filter(g => g.needed)],
    },
    {
      title: 'MY MAP',
      hint: 'These pictures stand on the globe and on the flat map. You can replace each of them.',
      inner: [
        ...MAP_PICTURES.map(({ title, pictures }) => ({
          title,
          items: Object.entries(pictures).map(([name, label]) => ofMap(name, label)),
        })),
        ...inClasses(onMap),
      ],
      items: needed.filter(g => uploaded(g.own!)).map(g => ({ ...g, needed: false })),
    },
    {
      title: '3D MODELS',
      hint: 'These models stand in the close-up of MY MAP. You can download each of them; a new model comes with a new version of the app.',
      inner: [
        ...MODELS.map(([title, kind, names]) => ({
          title,
          // a container stands under its code when Master Data has it
          items: [...names.split(' ').map(n => `${kind}-${n}`), ...(ALSO[title] ?? [])]
            .filter(n => !shown.has(n))
            .map(model),
        })),
        ...inClasses(models),
      ],
    },
    {
      title: 'LOGOS',
      hint: 'You can download each logo; a new logo comes with a new version of the app.',
      items: LOGOS.map(([name, file]) => ({ name, file: `/pwa/${file}`, picture: `url(/pwa/${file})`, wide: true })),
    },
    {
      title: 'FLAGS',
      hint: 'The flags stand beside countries in the lists and on the ships of MY MAP.',
      items: FLAGS.split(' ').map(code => ({
        ...{ name: code.toUpperCase(), country: code.toUpperCase(), file: `/flags/256/${code}.png` },
        picture: `url(/flags/96/${code}.png)`,
      })),
    },
  ]
}
