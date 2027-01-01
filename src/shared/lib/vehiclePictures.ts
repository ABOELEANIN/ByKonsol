// Which picture shows a vehicle. A variant code such as RTGCBX-DY42 has one set of pictures for its first six letters, the base
// code: an icon, a picture on My MAP and a 3D model, all in files called truck-rtgcbx. Cab, drive, size and axles are written
// beside it. A vehicle without a picture of its own shows the one of its family, or else the nearest one (docs/adr/0125).

/** The files there are, by the letters after truck-. New pictures of the owner: add their base codes here. Four or two letters
 *  are the picture of a family or a class. */
const DRAWN = ['puegtm', 'puegdb', 'rtegjm', 'trgcdv', 'trtcrf', 'trgcds', 'pueb', 'putc', 'rtbk', 'rttc']
const FILES = {
  icon: new Set(DRAWN),
  map: new Set([...DRAWN, 'vnsvcr']),
  model: new Set([...DRAWN, 'trgccs', 'trgcfb', 'rt', 'trci', 'trhp', 'trlb']),
}
type VehiclePicture = keyof typeof FILES

/** The nearest picture of a family or class that has no file of its own; the four letters count before the two. */
const NEAR: Record<string, string> = {
  ...{ pu: 'puegdb', rt: 'rtegjm', rtim: 'rtbk', tr: 'trgcdv', trtc: 'trtcrf', trcg: 'trlb' },
  ...{ tu: 'trgcds', trci: 'trgcds', trhp: 'trgcds', trdb: 'trgcds', trvc: 'trgcds', tral: 'trgcds' },
}
/** The courier van stands for every van: as an icon the one of DEX, as a model the first one of the owner */
const VAN: Record<VehiclePicture, string> = { icon: 'mode-dex', map: 'truck-vnsvcr', model: 'van-delivery' }

const PART = /^(PU|VN|RT|TR|TU)[A-Z]*$/i
const END = /^[A-Z0-9]{4}$/i
/** The base code of a vehicle in small letters, or the family or class if that is all there is; empty for any other code */
function baseOf(code: string | null | undefined) {
  const [base, end, more] = (code ?? '').split('-')
  const whole =
    end === undefined ? [2, 4, 6].includes(base.length) : base.length === 6 && END.test(end) && more === undefined
  return whole && PART.test(base) ? base.toLowerCase() : ''
}

/** The name under which the pictures of a vehicle are kept, also the ones the Portal Super Admin uploads: truck-rtgcbx */
export type VehicleName = `truck-${string}`
export function vehicleName(code: string | null | undefined): VehicleName | undefined {
  const base = baseOf(code)
  return base ? `truck-${base}` : undefined
}

/** Whether the app has a picture of this very vehicle */
export const isDrawn = (kind: VehiclePicture, code: string) => FILES[kind].has(baseOf(code))
/** Every picture of a vehicle that comes with the app */
export const drawnVehicles = (kind: VehiclePicture) => [...FILES[kind]].sort().map((f): VehicleName => `truck-${f}`)

/** The file that shows a vehicle, for a variant code, a base code, a family or a class: its own, the one of its family, or the
 *  nearest one. Undefined for a code that is no vehicle. */
export function vehicleFile(kind: VehiclePicture, code: string | null | undefined): string | undefined {
  const base = baseOf(code)
  if (!base) return undefined
  const [own, family, kindOf] = [base, base.slice(0, 4), base.slice(0, 2)]
  const file = [own, family, NEAR[family], kindOf, NEAR[kindOf]].find(f => f && FILES[kind].has(f))
  return file ? `truck-${file}` : VAN[kind]
}
