// The parts of CesiumJS that the satellite globe (globe.ts) uses. Cesium is loaded from its CDN at run time
// (loadCesium), so the npm package and its 50 MB of types are not installed; these names describe only what we call.

/** A point in Earth-centred space (metres). */
export type Cartesian3 = { x: number; y: number; z: number }
export type Cartesian2 = { x: number; y: number }
export type Cartographic = { longitude: number; latitude: number; height: number }
export type CzColor = { readonly __color: true }
export type CzMaterial = { readonly __material: true }
export type BoundingSphere = { center: Cartesian3; radius: number }
export type HeadingPitchRange = { heading: number; pitch: number; range: number }

export type PolylineCollection = {
  add(o: { positions: Cartesian3[]; width: number; material: CzMaterial }): unknown
  removeAll(): void
}
export type Occluder = { cameraPosition: Cartesian3; isPointVisible(p: Cartesian3): boolean }

type Camera = {
  heading: number
  pitch: number
  positionWC: Cartesian3
  positionCartographic: Cartographic
  frustum: { fovy?: number; fov: number }
  pickEllipsoid(p: Cartesian2): Cartesian3 | undefined
  flyToBoundingSphere(s: BoundingSphere, o: { offset: HeadingPitchRange; duration: number }): void
}
export type CzScene = {
  camera: Camera
  canvas: HTMLCanvasElement
  imageryLayers: { add(l: unknown): void; remove(l: unknown, destroy: boolean): void }
  primitives: { add<T>(p: T): T }
  globe: {
    baseColor: CzColor
    showGroundAtmosphere: boolean
    enableLighting: boolean
    maximumScreenSpaceError: number
    lightingFadeOutDistance: number
    lightingFadeInDistance: number
    dynamicAtmosphereLighting: boolean
  }
  highDynamicRange: boolean
  screenSpaceCameraController: { minimumZoomDistance: number; maximumZoomDistance: number }
  postRender: { addEventListener(f: () => void): void; removeEventListener(f: () => void): void }
  requestRender(): void
}
type JulianDate = { readonly __julian: true }
export type CesiumWidget = {
  scene: CzScene
  clock: { currentTime: JulianDate }
  useDefaultRenderLoop: boolean
  destroy(): void
}

type New<A extends unknown[], R> = new (...a: A) => R

/** The Cesium module (window.Cesium). */
export type Cesium = {
  Cartesian2: New<[number?, number?], Cartesian2>
  Cartesian3: New<[], Cartesian3> & {
    ZERO: Cartesian3
    fromDegrees(lon: number, lat: number, h?: number): Cartesian3
    fromRadians(lon: number, lat: number, h?: number): Cartesian3
    fromDegreesArrayHeights(a: number[]): Cartesian3[]
    distance(a: Cartesian3, b: Cartesian3): number
  }
  Cartographic: { fromCartesian(c: Cartesian3): Cartographic }
  Color: { BLACK: CzColor; fromCssColorString(s: string): CzColor }
  Material: { fromType(type: string, u: Record<string, unknown>): CzMaterial }
  Credit: New<[string, boolean], unknown>
  UrlTemplateImageryProvider: New<[{ url: string; maximumLevel: number; credit: unknown }], unknown>
  ImageryLayer: New<[unknown, Record<string, unknown>?], unknown>
  JulianDate: { fromDate(d: Date): JulianDate }
  EllipsoidTerrainProvider: New<[], unknown>
  CesiumWidget: New<[HTMLElement, Record<string, unknown>], CesiumWidget>
  Ellipsoid: { WGS84: { scaleToGeodeticSurface(c: Cartesian3, out: Cartesian3): Cartesian3 | undefined } }
  EllipsoidalOccluder: New<[unknown, Cartesian3], Occluder>
  PolylineCollection: New<[], PolylineCollection>
  BoundingSphere: New<[Cartesian3, number], BoundingSphere> & { fromPoints(p: Cartesian3[]): BoundingSphere }
  HeadingPitchRange: New<[number, number, number], HeadingPitchRange>
  SceneTransforms: { worldToWindowCoordinates(s: CzScene, p: Cartesian3, out: Cartesian2): Cartesian2 | undefined }
}
