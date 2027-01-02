import { page } from '../ui/firstScreen'

/**
 * The scene's files, by their path on the site. All of them come through the page's own `file` (tools/page/early.js),
 * which is what lets the first ones start before this code has arrived and the loading screen count what has come in.
 */
export const file = (path: string) => page?.file(path) ?? fetch(import.meta.env.BASE_URL + path).then((answer) => answer.arrayBuffer())

/** A picture as an element, which holds it compressed until it is needed. */
export async function picture(path: string) {
  const image = new Image()
  image.src = URL.createObjectURL(new Blob([await file(path)]))
  await image.decode()
  URL.revokeObjectURL(image.src)
  return image
}

export interface Pixels {
  width: number
  height: number
  pixels: Uint8Array
}
/** A picture as bare pixels, unpacked beside the page where a browser can, or else here. */
export async function pixelsOf(path: string): Promise<Pixels> {
  const bytes = await file(path)
  const worker = new Worker(new URL('./pixels.worker.ts', import.meta.url), { type: 'module' })
  const beside = await new Promise<Pixels | null>((done) => {
    worker.onmessage = (e: MessageEvent<Pixels | null>) => done(e.data)
    worker.onerror = () => done(null)
    worker.postMessage(bytes)
  })
  worker.terminate()
  if (beside) return beside
  const image = await picture(path)
  const canvas = document.createElement('canvas')
  const [width, height] = [(canvas.width = image.naturalWidth), (canvas.height = image.naturalHeight)]
  const pen = canvas.getContext('2d')!
  pen.drawImage(image, 0, 0)
  return { width, height, pixels: new Uint8Array(pen.getImageData(0, 0, width, height).data.buffer) }
}
