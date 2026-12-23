export const font = "'Poppins',sans-serif"

const moduleColor: Record<string, string> = {
  FOU: '#38BDF8',
  FIN: '#A855F7',
  LOU: '#22C55E',
  LIN: '#F97316',
}
/** The colour of a shipment: that of its module. */
export const colorOf = (module: string | null) => moduleColor[module ?? ''] ?? '#38BDF8'

/** The reference of a shipment, or the first signs of its id. */
export const titleOf = (reference: string | null, id: string) => reference || id.slice(0, 8).toUpperCase()
