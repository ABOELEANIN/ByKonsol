// Prepares a picture for ICON LIBRARY: PNG, WebP, JPEG or SVG in, a small square picture with a clear background out.
const SIDE = 192

export async function iconPicture(file: File): Promise<string> {
  const address = URL.createObjectURL(file)
  try {
    const im = new Image()
    await new Promise<void>((ok, bad) => {
      im.onload = () => ok()
      im.onerror = () => bad(new Error('This file is not a picture. Use PNG, WebP or SVG.'))
      im.src = address
    })
    const w = im.naturalWidth || SIDE,
      h = im.naturalHeight || SIDE
    const k = SIDE / Math.max(w, h)
    const cv = document.createElement('canvas')
    cv.width = cv.height = SIDE
    const g = cv.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(im, (SIDE - w * k) / 2, (SIDE - h * k) / 2, w * k, h * k)
    // a browser that cannot write WebP gives PNG here
    return cv.toDataURL('image/webp', 0.9)
  } finally {
    URL.revokeObjectURL(address)
  }
}
