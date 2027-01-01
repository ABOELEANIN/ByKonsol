// Which 3D model shows a container or a ULD. The first models of the owner have names of their own; every other one is called
// like its picture (unitPictures.ts).
import { pictureFile } from './unitPictures'

const FIRST: Record<string, string> = {
  'container-20gp': 'cargo-container-20',
  'container-40gp': 'cargo-container-40',
  'container-40hc': 'cargo-container-40',
  'container-20ot': 'cargo-container-20-open-top',
  'container-40ot': 'cargo-container-40-open-top',
  'container-20rf': 'cargo-container-20-reefer',
  'container-40rf': 'cargo-container-reefer',
  'container-20fr': 'cargo-container-20-flat',
  'container-40fr': 'cargo-container-flat',
  'container-20tk': 'cargo-container-tank',
  'uld-ulcake': 'cargo-air-container',
}
/** The model for the name of a picture; a new ULD without one is an air pallet */
export function unitModel(name: string): string {
  const file = FIRST[name] ?? pictureFile(name)
  return file === 'mode-afr' ? 'cargo-air-pallet' : (FIRST[file] ?? file)
}
