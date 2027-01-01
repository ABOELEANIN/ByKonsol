// Which picture shows a vehicle. A variant code such as RTGCBX-DY42 has one set of pictures for its first six letters, the base
// code: an icon, a picture on My MAP and a 3D model, all in files called truck-rtgcbx. Cab, drive, size and axles are written
// beside it. A vehicle without pictures of its own shows the ones of its family (docs/adr/0125).

/** The vehicles that have pictures: the four letters of each family, then the last two of each of its vehicles. The first one
 *  stands for the family, and for a new vehicle of it. New pictures of the owner: add their letters here. */
const DRAWN: Record<string, string> = {
  pugc: 'stsblbhs',
  pucv: 'schccphr',
  pupl: 'fbdsskcg',
  pueb: 'dvsdcssh',
  putc: 'inchfzmt',
  pudp: 'rtsttwct',
  pusv: 'utmwlrcr',
  pusp: 'glprwtdr',
  pueg: 'tmdb',
  vngc: 'pvcvcwhvpdbx',
  vncl: 'inchfzmtph',
  vnsv: 'mwsgghflcr',
  rteg: 'jm',
  rtgc: 'bxcsfbdshscgtldd',
  rttc: 'inchfzmtph',
  rtbk: 'rdsdtwbtgrfd',
  rttk: 'wtflchfgmklpcybi',
  rtim: 'ctsbhlsk',
  rtsc: 'acmceqlglvpoglgafrlc',
  turd: 'stlltnicrf',
  tuhd: 'hhcoof',
  tuyt: 'ptydrr',
  trgc: 'dvcstsfbdshsotoscnmgjbddstcapv',
  trtc: 'rfchfzinmthtphdfvtrd',
  trci: 'sasbscsdtwmfexgnsltpsitkswgsro',
  trhp: 'ldlylsdergfghgefedelermhmapsbdgbwbwtbopltlbvth',
  trlb: 'ftctwafomkeolocobiatithevasemcsr',
  trcg: 'lplnngoxniarcdhyamcytu',
  trdb: 'etsybttthbsocepbflgrfewfblejsmclgd',
  trvc: 'acecdcccmotrbcycrceq',
  tral: 'lihrpolfaghasulgfrsg',
  tris: 'klglpnppcbrlbrcrgafuhvabairrdrty',
  trwr: 'wscporhkskrehwmw',
}
/** The family that stands for a class */
const CLASSES: Record<string, string> = { pu: 'pugc', vn: 'vngc', rt: 'rtgc', tr: 'trgc', tu: 'turd' }

const PART = /^(PU|VN|RT|TR|TU)[A-Z]*$/i
const END = /^[A-Z0-9]{4}$/i
/** The base code of a vehicle in small letters, or the family or class if that is all there is; empty for any other code */
function baseOf(code: string | null | undefined) {
  const [base, end, more] = (code ?? '').split('-')
  const whole =
    end === undefined ? [2, 4, 6].includes(base.length) : base.length === 6 && END.test(end) && more === undefined
  return whole && PART.test(base) ? base.toLowerCase() : ''
}
const pairs = (letters: string) => letters.match(/../g) ?? []

/** The name under which the pictures of a vehicle are kept, also the ones the Portal Super Admin uploads: truck-rtgcbx */
export type VehicleName = `truck-${string}`
export function vehicleName(code: string | null | undefined): VehicleName | undefined {
  const base = baseOf(code)
  return base ? `truck-${base}` : undefined
}

/** Every vehicle whose pictures come with the app */
export const drawnVehicles = (): VehicleName[] =>
  Object.entries(DRAWN).flatMap(([family, letters]) =>
    pairs(letters).map((two): VehicleName => `truck-${family}${two}`),
  )

/** The file that shows a vehicle, for a variant code, a base code, a family or a class. Undefined for a code that is no vehicle. */
export function vehicleFile(code: string | null | undefined): VehicleName | undefined {
  const base = baseOf(code)
  if (!base) return undefined
  const family = DRAWN[base.slice(0, 4)] ? base.slice(0, 4) : CLASSES[base.slice(0, 2)]
  const all = pairs(DRAWN[family])
  const own = all.find(two => family + two === base)
  return `truck-${family}${own ?? all[0]}`
}
