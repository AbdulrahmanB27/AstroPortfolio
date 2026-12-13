/**
 * Dark artwork on a see-through ground (a wordmark, an icon) cannot be seen on a dark page. Read once, from a
 * few of the picture's pixels when it has loaded: is a good part of it see-through, and is what is drawn dark?
 */
export function wantsLightGround(img: HTMLImageElement): boolean {
  try {
    const n = 12
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = n
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    ctx.drawImage(img, 0, 0, n, n)
    const px = ctx.getImageData(0, 0, n, n).data
    let drawn = 0
    let light = 0
    for (let i = 0; i < px.length; i += 4) {
      const a = px[i + 3] / 255
      drawn += a
      light += (a * (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2])) / 255
    }
    return drawn > 0 && drawn < n * n * 0.85 && light / drawn < 0.5
  } catch {
    // a picture from another site may not be read: it keeps the frame's own ground
    return false
  }
}
