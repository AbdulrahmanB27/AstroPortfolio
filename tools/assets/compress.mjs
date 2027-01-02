// Slims and Draco-compresses the GLBs in public/models in place. Run after the Blender build scripts:
//   node tools/assets/compress.mjs [name.glb ...]
// A file that is already compressed is left alone; --again encodes it anew (after a change to what is set below).
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRDracoMeshCompression } from '@gltf-transform/extensions'
import { draco, prune, weld } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { dropBuried, dropUnread, evenColors } from './slim.mjs'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'models')
const args = process.argv.slice(2)
const again = args.includes('--again')
const only = args.filter((a) => !a.startsWith('--'))

/**
 * What the site reads of a material, by its name: texture coordinates only where light is baked into a texture,
 * normals only where the scene's lights fall. `position` stays at 14 bits: the ground's grain is drawn from the
 * place of each point, so a coarser grid shows. A lower `speed` packs tighter and takes longer to unpack: at 3
 * a model opens as fast as it did at 5 with the colours in full, and the terrain, now far lighter, can have 0.
 */
const COMMON = { uv: /Bake$/, normals: /^(?!AirlockBake$)/, position: 14, normal: 10, color: 7, speed: 3 }
const MODELS = {
  'cockpit.glb': { normals: /^$/ },
  'home_terrain.glb': { color: 6, speed: 0, buried: { things: 'Rocks', ground: 'Terrain' } },
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
})
// GitHub Pages sends models gzipped: that is the size a visitor downloads
const sizes = (bytes) => `${(bytes.length / 1024).toFixed(0)} KB (${(gzipSync(bytes).length / 1024).toFixed(0)} KB sent)`

for (const name of readdirSync(dir).filter((f) => f.endsWith('.glb') && (only.length === 0 || only.includes(f)))) {
  const file = join(dir, name)
  const before = readFileSync(file)
  const doc = (await io.readBinary(before)).setLogger(new Logger(Logger.Verbosity.WARN))
  if (!again && doc.getRoot().listExtensionsUsed().some((e) => e instanceof KHRDracoMeshCompression)) {
    console.log(`${name.padEnd(20)} already compressed: ${sizes(before)}`)
    continue
  }
  const set = { ...COMMON, ...MODELS[name] }
  dropUnread(doc, set)
  if (set.buried) dropBuried(doc, set.buried)
  evenColors(doc)
  await doc.transform(
    weld(),
    prune({ keepAttributes: true, keepLeaves: true, keepExtras: true }),
    draco({ method: 'edgebreaker', encodeSpeed: set.speed, decodeSpeed: set.speed, quantizePosition: set.position, quantizeNormal: set.normal, quantizeColor: set.color, quantizeTexcoord: 13 }),
  )
  const after = await io.writeBinary(doc)
  writeFileSync(file, after)
  console.log(`${name.padEnd(20)} ${sizes(before)} -> ${sizes(after)}`)
}
