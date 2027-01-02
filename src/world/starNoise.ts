import * as THREE from 'three'
import { FLOW_SIZE, SIZE, flowFields, softNoise } from './fields'
import { beside } from './fieldsBeside'

export { FLOW_CELLS } from './fields'

/**
 * Two small tiling textures that the star reads instead of evaluating noise per pixel (texture lookups compile
 * instantly and cost a fraction of analytic noise over a disc that fills the sky).
 *   starNoise  soft cloudy noise, for the corona's streamers
 *   starFlow   what bends the lines drawn on the star's surface: a stream function, where its flow carries
 *              each point, and one more smooth field. The lines are contours of a field that these push
 *              around, so they need more steps than eight bits give: with 256 levels a contour wobbles from
 *              texel to texel.
 */
function noiseTexture(soft: Float32Array) {
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let i = 0; i < SIZE * SIZE; i++) {
    const value = Math.round(soft[i] * 255)
    data[i * 4] = value
    data[i * 4 + 1] = value
    data[i * 4 + 2] = value
    data[i * 4 + 3] = 255
  }
  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Red: the stream function. Green and blue: where its flow carries a point (see 'carried'). Alpha: a smooth
 * field.
 */
function flowTexture([stream, across, down, field]: Float32Array[]) {
  const data = new Uint16Array(FLOW_SIZE * FLOW_SIZE * 4)
  const half = THREE.DataUtils.toHalfFloat
  for (let i = 0; i < FLOW_SIZE * FLOW_SIZE; i++) {
    data[i * 4] = half(stream[i])
    data[i * 4 + 1] = half(across[i])
    data[i * 4 + 2] = half(down[i])
    data[i * 4 + 3] = half(field[i])
  }
  // half floats, read between texels: every WebGL 2 device can do that. No smaller copies: the fields have
  // nothing in them that a distant star could alias.
  const tex = new THREE.DataTexture(data, FLOW_SIZE, FLOW_SIZE, THREE.RGBAFormat, THREE.HalfFloatType)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

let noise: THREE.DataTexture | null = null
let flow: THREE.DataTexture | null = null
export const starNoise = () => (noise ??= noiseTexture(softNoise()))
export const starFlow = () => (flow ??= flowTexture(flowFields()))

let made: Promise<void> | null = null
/** Has both made beside the page. Without this (or if it fails) they are made on the spot, for whoever asks first. */
export const starTextures = () =>
  (made ??= Promise.all([
    beside<Float32Array>('soft').then(([soft]) => void (noise ??= noiseTexture(soft))),
    beside<Float32Array>('flow').then((fields) => void (flow ??= flowTexture(fields))),
  ]).then(
    () => undefined,
    () => undefined,
  ))
