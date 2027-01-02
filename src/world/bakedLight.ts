import * as THREE from 'three'
import { pixelsOf, type Pixels } from './files'

/** What one step hands over: four megabytes. */
const STEP = 2 ** 22

/**
 * A texture for a picture that holds light worked out beforehand, for a model that is drawn unlit. These pictures
 * are the largest things the scene has, and handing one to the graphics card whole holds the page for a third of a
 * second. So the card is asked for the room early, where nobody sees it take its time (`makeRoom`), the picture is
 * unpacked beside the page (`unpack`), and it is handed over in strips (`fill`). Its pixels are then let go.
 */
export class BakedLight extends THREE.DataTexture {
  /** On their way, or here. Null once they have been handed over. */
  private unpacked?: Promise<Pixels> | null

  constructor(
    private readonly path: string,
    size: number,
  ) {
    super(null, size, size)
    this.source.dataReady = false
    this.generateMipmaps = true
    this.colorSpace = THREE.SRGBColorSpace
    this.magFilter = THREE.LinearFilter
    this.minFilter = THREE.LinearMipmapLinearFilter
    this.anisotropy = 8
    this.needsUpdate = true
  }

  makeRoom(gl: THREE.WebGLRenderer) {
    gl.initTexture(this)
  }

  /** May be asked for any number of times, before there is time to fill it: it is done once. */
  unpack() {
    if (this.unpacked !== undefined) return
    this.unpacked = pixelsOf(this.path)
    this.unpacked.catch(() => undefined)
  }

  async fill(gl: THREE.WebGLRenderer, pause: () => Promise<void>) {
    const { width, height, pixels } = await (this.unpacked ?? pixelsOf(this.path))
    this.unpacked = null
    this.onUpdate = null
    this.makeRoom(gl)
    // straight to WebGL: three can copy a strip too, but each time it asks the graphics card how things stand, and waits
    const webgl = gl.getContext() as WebGL2RenderingContext
    const { __webglTexture: room } = gl.properties.get(this) as { __webglTexture: WebGLTexture }
    const rows = Math.max(1, Math.floor(STEP / (4 * width)))
    for (let y = 0; y < height; y += rows) {
      await pause()
      gl.state.bindTexture(webgl.TEXTURE_2D, room)
      webgl.pixelStorei(webgl.UNPACK_FLIP_Y_WEBGL, false)
      webgl.pixelStorei(webgl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      webgl.pixelStorei(webgl.UNPACK_ALIGNMENT, 4)
      webgl.texSubImage2D(webgl.TEXTURE_2D, 0, 0, y, width, Math.min(rows, height - y), webgl.RGBA, webgl.UNSIGNED_BYTE, pixels, 4 * width * y)
    }
    // its smaller copies, made from the whole picture
    webgl.generateMipmap(webgl.TEXTURE_2D)
    gl.state.unbindTexture()
    // a graphics card that was reset has lost the picture, and three then asks for the texture again
    this.onUpdate = () => void this.fill(gl, pause)
  }
}
