// What APP GRAPHICS SETTINGS lists: every picture of the app that is not an icon, in groups.
import { graphicPicture, MAP_PICTURES, NEEDED_PICTURES, ownGraphic } from '@/shared/lib/mapPictures'
import { ALSO, FLAGS, LOGOS, MODELS, MORE_TRAILERS } from './graphicFiles'
import type { Group } from './groups'
import { TRUCK_CLASSES } from './truckClasses'

/** `label` is an interface text, `truck` says that it is the code and description of a truck, which then stand for the name, `country` the code of a flag, `own` the name under which an uploaded picture is kept
 *  (without it the graphic comes with the app), `file` what DOWNLOAD gives (none while it is missing). `picture` is a CSS background. */
export type Graphic = {
  name: string
  label?: string
  truck?: boolean
  country?: string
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

const ofMap = (name: string, label: string): Graphic => ({
  ...{ name, label, own: ownGraphic(name), file: `/icons/v1/map/${name}.webp`, picture: graphicPicture(name) },
})
const needed = Object.entries(NEEDED_PICTURES).map(([name, { label }]) => ({
  ...ofMap(name, label),
  file: undefined,
  needed: true,
}))

/** The trucks by class, each under its code and description */
const trucks = (of: (name: string, label: string) => Graphic): Group<Graphic>[] =>
  TRUCK_CLASSES.map(c => ({ title: c.title, items: c.trucks.map(t => ({ ...of(t.icon, t.label), truck: true })) }))
// until the owner's model of the PVAN is there, it has the first van
const truckModel = (name: string, label: string) => ({
  ...model(name === 'truck-pvan' ? 'van-delivery' : name),
  label,
})

/** `uploaded` tells whether the Portal Super Admin gave a picture of his own: then it is no longer missing. */
export const graphicGroups = (uploaded: (own: string) => boolean): Group<Graphic>[] => [
  {
    title: 'GRAPHICS NEEDED',
    hint: 'These places have no picture of their own yet. New pages are added here as the app grows. Until you upload a picture, the nearest icon or a simple sign is shown.',
    items: needed.filter(g => !uploaded(g.own!)),
  },
  {
    title: 'MY MAP',
    hint: 'These pictures stand on the globe and on the flat map. You can replace each of them.',
    inner: [
      ...MAP_PICTURES.map(({ title, pictures }) => ({
        title,
        items: Object.entries(pictures).map(([name, label]) => ofMap(name, label)),
      })),
      // one that is missing stands here too, so that every type of truck is in its class
      ...trucks((name, label) => {
        const missing = needed.find(g => g.name === name)
        return missing ? { ...missing, needed: !uploaded(missing.own!) } : ofMap(name, label)
      }),
    ],
  },
  {
    title: '3D MODELS',
    hint: 'These models stand in the close-up of MY MAP. You can download each of them; a new model comes with a new version of the app.',
    inner: [
      ...MODELS.map(([title, kind, names]) => ({
        title,
        items: [...names.split(' ').map(n => `${kind}-${n}`), ...(ALSO[title] ?? [])].map(model),
      })),
      ...trucks(truckModel).map(g =>
        g.title === 'Trailer' ? { ...g, items: [...(g.items ?? []), ...MORE_TRAILERS.map(model)] } : g,
      ),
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
