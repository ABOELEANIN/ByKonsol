// A stand-in for CesiumJS: a flat window on the Earth, ten pixels for a degree, that remembers what was drawn on it.
type Pos = { lat: number; lon: number; h: number }
type Drawn = { positions: Pos[]; width: number; material: { type: string } }

class Lines {
  all: Drawn[] = []
  add = (line: Drawn) => void this.all.push(line)
  removeAll = () => void (this.all = [])
}
class Layers {
  all: unknown[] = []
  add = (layer: unknown) => void this.all.push(layer)
  remove = (layer: unknown) => void (this.all = this.all.filter(x => x !== layer))
}
const at = (lon: number, lat: number, h = 0): Pos => ({ lon, lat, h })
class Kept {
  given: unknown[]
  constructor(...given: unknown[]) {
    this.given = given
  }
}

export function fakeCesium() {
  const lines: Lines[] = []
  const flights: { at: Pos; range: number; heading: number; pitch: number }[] = []
  const layers = new Layers()
  const frames = new Set<() => void>()
  let gone = false
  const camera = {
    ...{ heading: 0, pitch: -1.5, frustum: { fovy: 1 }, positionWC: at(30, 30, 5e6) },
    positionCartographic: { longitude: (30 * Math.PI) / 180, latitude: (30 * Math.PI) / 180, height: 5e6 },
    pickEllipsoid: () => at(30, 30),
    flyToBoundingSphere: (sphere: { given: [Pos] }, { offset }: { offset: { given: [number, number, number] } }) => {
      const [heading, pitch, range] = offset.given
      flights.push({ at: sphere.given[0], range, heading, pitch })
    },
  }
  const scene = {
    ...{ camera, canvas: { clientWidth: 800, clientHeight: 600 }, globe: {}, imageryLayers: layers },
    ...{ screenSpaceCameraController: {}, primitives: { add: <T>(x: T) => x }, requestRender: () => {} },
    postRender: {
      addEventListener: (f: () => void) => void frames.add(f),
      removeEventListener: (f: () => void) => void frames.delete(f),
    },
  }
  const Cesium = {
    ...{ ImageryLayer: Kept, UrlTemplateImageryProvider: Kept, Credit: Kept, EllipsoidTerrainProvider: Kept },
    ...{ HeadingPitchRange: Kept, Cartesian2: Kept },
    BoundingSphere: Object.assign(class extends Kept {}, {
      fromPoints: (all: Pos[]) => ({
        center: at((all[0].lon + all[all.length - 1].lon) / 2, (all[0].lat + all[all.length - 1].lat) / 2),
        radius: 1e6,
      }),
    }),
    PolylineCollection: class extends Lines {
      constructor() {
        super()
        lines.push(this)
      }
    },
    CesiumWidget: class {
      scene = scene
      clock = {}
      destroy = () => void (gone = true)
    },
    EllipsoidalOccluder: class {
      isPointVisible = (p: Pos) => Math.abs(p.lon - 30) < 90
    },
    Cartesian3: Object.assign(class {}, {
      ZERO: at(0, 0),
      fromDegrees: at,
      fromRadians: (lon: number, lat: number, h = 0) => at((lon * 180) / Math.PI, (lat * 180) / Math.PI, h),
      fromDegreesArrayHeights: (n: number[]) =>
        Array.from({ length: n.length / 3 }, (_, i) => at(n[i * 3], n[i * 3 + 1], n[i * 3 + 2])),
      distance: (a: Pos, b: Pos) => Math.hypot(a.lat - b.lat, a.lon - b.lon) * 111000 + Math.abs(a.h - b.h),
    }),
    Cartographic: {
      fromCartesian: (p: Pos) => ({ latitude: (p.lat * Math.PI) / 180, longitude: (p.lon * Math.PI) / 180 }),
    },
    Ellipsoid: { WGS84: { scaleToGeodeticSurface: (p: Pos) => p } },
    Color: { BLACK: 'black', fromCssColorString: (c: string) => c },
    Material: { fromType: (type: string, given: object) => ({ type, ...given }) },
    JulianDate: { fromDate: (d: Date) => d },
    SceneTransforms: {
      worldToWindowCoordinates: (_: unknown, p: Pos) => ({ x: 400 + (p.lon - 30) * 10, y: 300 - (p.lat - 30) * 10 }),
    },
  }
  /** borders, home, flows, track, route: in the order the globe makes them */
  const drawn = (which: number) => lines[which].all
  return { Cesium, camera, flights, layers, drawn, draw: () => frames.forEach(f => f()), isGone: () => gone }
}
