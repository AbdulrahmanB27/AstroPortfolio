/** Unpacks a picture to its bare pixels, four bytes each. Answers with nothing where a browser cannot do that here. */
addEventListener('message', async ({ data }: MessageEvent<ArrayBuffer>) => {
  const answer = (pixels: unknown, hand: Transferable[] = []) => (self as unknown as Worker).postMessage(pixels, hand)
  try {
    const picture = await createImageBitmap(new Blob([data]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    const { width, height } = picture
    const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
    pen.drawImage(picture, 0, 0)
    const pixels = new Uint8Array(pen.getImageData(0, 0, width, height).data.buffer)
    answer({ width, height, pixels }, [pixels.buffer])
  } catch {
    answer(null)
  }
})
