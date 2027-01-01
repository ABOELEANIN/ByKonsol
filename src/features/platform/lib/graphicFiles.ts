// The files in public/ that APP GRAPHICS SETTINGS lists beside the pictures of the map. A test compares both.
/** Name of the group, kind, and the models of that kind; the trucks are in truckClasses.ts */
export const MODELS: [string, string, string][] = [
  [
    'SHIPS',
    'ship',
    'container-feeder container-large bulk general-cargo reefer roro tanker-oil tanker-gas river-barge',
  ],
  ['PLANES', 'plane', 'freighter-large freighter-twin freighter-narrow passenger-wide turboprop'],
  ['Rail', 'train', 'locomotive container-wagon'],
  [
    'PLACES',
    'place',
    'sea-port airport air-cargo dry-port multimodal waterway border customs customs-inspection bulk-terminal oil-terminal roro-terminal factory factory-heavy free-zone warehouse warehouse-bonded warehouse-cold office office-small shop construction',
  ],
  ['EQUIPMENT', 'equip', 'ship-to-shore-crane yard-crane reach-stacker forklift aircraft-dollies tugboat'],
  [
    'CARGO',
    'cargo',
    'container-20 container-20-open-top container-20-flat container-20-reefer container-40 container-40-open-top container-flat container-reefer container-tank air-container air-pallet pallet crate drums bags steel-coil',
  ],
]
/** Models whose name begins with another word than the rest of their group */
export const ALSO: Record<string, string[]> = {
  CARGO: ['container-clear-20', 'container-clear-40hc'],
}
/** Trucks that show what they carry, beside the types a shipment can have: each is named by its code in the owner's list of
 *  trailers, truck-trlbft = TRLBFT, fuel tanker */
export const MORE_TRAILERS = ['trgccs', 'trgcfb', 'trhpld', 'trlbft', 'trcisb', 'rigid'].map(t => `truck-${t}`)
export const LOGOS: [string, string][] = [
  ['MyLogistics', 'MyLogistics_logo_2x.png'],
  ['ByK, 512', 'byk-512.png'],
  ['ByK, 192', 'byk-192.png'],
  ['ByK, 64', 'byk-64.png'],
  ['ByK, Apple', 'byk-apple-180.png'],
  ['ByK, Android, 512', 'byk-maskable-512.png'],
  ['ByK, Android, 192', 'byk-maskable-192.png'],
]

export const FLAGS =
  'ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bl bm bn bo bq br bs bt bv bw by bz ca cc cd cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz de dj dk dm do dz ec ee eg eh er es et eu fi fj fk fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu id ie il im in io iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mf mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ua ug um us uy uz va vc ve vg vi vn vu wf ws ye yt za zm zw'
