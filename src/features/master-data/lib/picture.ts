/** The address of a picture column, or null when it is not a file of this site or an https link. */
export const pictureSrc = (v: unknown) => {
  const s = String(v ?? '').trim()
  return /^(\/(?!\/)|https:\/\/)[^\s\\]+$/.test(s) ? s : null
}
