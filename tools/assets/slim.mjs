// What a model can lose before it is compressed, without a visitor seeing a difference.

/** Every vertex's place in space, as a number: corners that were split by a normal or a colour share it. */
function placesOf(position) {
  const places = new Map()
  const ids = new Uint32Array(position.getCount())
  const p = []
  for (let i = 0; i < ids.length; i++) {
    const key = position.getElement(i, p).map((v) => v.toFixed(5)).join()
    if (!places.has(key)) places.set(key, places.size)
    ids[i] = places.get(key)
  }
  return ids
}

/** Attributes the site's materials never read: texture coordinates without a texture, normals on baked light. */
export function dropUnread(doc, { uv, normals }) {
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const material = prim.getMaterial()?.getName() ?? ''
      if (!uv.test(material)) prim.setAttribute('TEXCOORD_0', null)
      if (!normals.test(material)) prim.setAttribute('NORMAL', null)
    }
}

/**
 * Blender writes a colour as four 16-bit numbers, which Draco keeps to the last bit. The fourth is always 1,
 * and the other three hold some sixty shades. As three plain numbers they are rounded like everything else.
 * Corners that meet in one smooth point, each with its own grain from the bake, get the average of their shades.
 */
export function evenColors(doc, apart = 0.05) {
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const color = prim.getAttribute('COLOR_0')
      if (!color) continue
      const normal = prim.getAttribute('NORMAL')
      const places = placesOf(prim.getAttribute('POSITION'))
      const rgb = new Float32Array(color.getCount() * 3)
      const points = new Map()
      const c = []
      const n = []
      for (let i = 0; i < places.length; i++) {
        rgb.set(color.getElement(i, c).slice(0, 3), i * 3)
        const key = `${places[i]},${normal ? normal.getElement(i, n).map((v) => v.toFixed(2)).join() : ''}`
        if (!points.has(key)) points.set(key, [])
        points.get(key).push(i)
      }
      for (const corners of points.values()) {
        // one group per shade: two surfaces may meet in a point with the light on one and not on the other
        const groups = []
        for (const i of corners) {
          const group = groups.find((g) => [0, 1, 2].every((k) => Math.abs(rgb[g[0] * 3 + k] - rgb[i * 3 + k]) < apart))
          if (group) group.push(i)
          else groups.push([i])
        }
        for (const group of groups)
          for (let k = 0; k < 3; k++) {
            const mean = group.reduce((sum, i) => sum + rgb[i * 3 + k], 0) / group.length
            for (const i of group) rgb[i * 3 + k] = mean
          }
      }
      color.setType('VEC3').setNormalized(false).setArray(rgb)
    }
}

/** The height of a ground mesh under a point, or null beside it. */
function groundHeight(prim, cell = 0.5) {
  const p = prim.getAttribute('POSITION').getArray()
  const index = prim.getIndices().getArray()
  const cells = new Map()
  const at = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`
  for (let t = 0; t < index.length; t += 3) {
    const xs = [0, 1, 2].map((k) => p[index[t + k] * 3])
    const zs = [0, 1, 2].map((k) => p[index[t + k] * 3 + 2])
    for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.max(...xs) / cell; x++)
      for (let z = Math.floor(Math.min(...zs) / cell); z <= Math.max(...zs) / cell; z++) {
        const key = `${x},${z}`
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(t)
      }
  }
  return (x, z) => {
    for (const t of cells.get(at(x, z)) ?? []) {
      const [a, b, c] = [0, 1, 2].map((k) => index[t + k] * 3)
      const area = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2])
      const u = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / area
      const v = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / area
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0002) return u * p[a + 1] + v * p[b + 1] + (1 - u - v) * p[c + 1]
    }
    return null
  }
}

/** Faces of `things` that lie wholly under `ground`: more than half of a scattered rock. */
export function dropBuried(doc, { things, ground }) {
  const prims = (name) => doc.getRoot().listMeshes().filter((m) => m.getName() === name).flatMap((m) => m.listPrimitives())
  const height = groundHeight(prims(ground)[0])
  // a millimetre of care, and the sides and the middle are asked as well as the corners: the ground is not flat
  const buried = ([x, y, z]) => y < (height(x, z) ?? -Infinity) - 0.001
  const middle = (...points) => [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length)
  for (const prim of prims(things)) {
    const position = prim.getAttribute('POSITION')
    const index = prim.getIndices()
    const all = index.getArray()
    const kept = []
    for (let t = 0; t < all.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => position.getElement(all[t + k], []))
      const hidden = [a, b, c, middle(a, b), middle(b, c), middle(c, a), middle(a, b, c)].every(buried)
      if (!hidden) kept.push(all[t], all[t + 1], all[t + 2])
    }
    index.setArray(new Uint32Array(kept))
  }
}
