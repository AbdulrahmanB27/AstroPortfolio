// Tone statistics of a rectangle of a picture, for bringing a render to a reference by numbers and not by eye.
//   node tools/qa/tones.mjs <file> <x,y,w,h> [label]
// Prints the mean colour of the darkest tenth, the middle and the brightest of the rectangle's pixels, ranked
// by luminance, with their saturation, and the luminance at four percentiles.
import sharp from 'sharp'

const [file, rect, label] = process.argv.slice(2)
if (!file || !rect) {
  console.error('usage: node tools/qa/tones.mjs <file> <x,y,w,h> [label]')
  process.exit(1)
}
const [left, top, width, height] = rect.split(',').map(Number)
const { data } = await sharp(file).extract({ left, top, width, height }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const pixels = []
for (let i = 0; i < data.length; i += 3) {
  const r = data[i], g = data[i + 1], b = data[i + 2]
  pixels.push([r, g, b, 0.2126 * r + 0.7152 * g + 0.0722 * b])
}
pixels.sort((a, b) => a[3] - b[3])
const mean = (from, to) => {
  const start = Math.floor(from * pixels.length)
  const part = pixels.slice(start, Math.max(Math.floor(to * pixels.length), start + 1))
  return [0, 1, 2].map((c) => Math.round(part.reduce((sum, p) => sum + p[c], 0) / part.length))
}
const saturation = (c) => (Math.max(...c) ? ((Math.max(...c) - Math.min(...c)) / Math.max(...c)).toFixed(2) : '0')
const row = (name, c) => `  ${name} rgb(${c.join(',')}) sat ${saturation(c)}`
const at = (p) => pixels[Math.min(pixels.length - 1, Math.floor(pixels.length * p))][3].toFixed(0)
console.log([
  label ?? file,
  row('darkest 10% ', mean(0, 0.1)),
  row('lower mid   ', mean(0.25, 0.45)),
  row('middle      ', mean(0.45, 0.55)),
  row('upper mid   ', mean(0.6, 0.8)),
  row('brightest 5%', mean(0.95, 1)),
  row('brightest 1%', mean(0.99, 1)),
  `  luminance p10 ${at(0.1)} p50 ${at(0.5)} p90 ${at(0.9)} p99 ${at(0.99)}`,
].join('\n'))
