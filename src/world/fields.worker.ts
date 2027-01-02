import { flowFields, grainField, softNoise } from './fields'

const makers = {
  soft: () => [softNoise()],
  flow: flowFields,
  grain: () => [grainField()],
}
export type Field = keyof typeof makers

addEventListener('message', ({ data }: MessageEvent<Field>) => {
  const fields = makers[data]()
  ;(self as unknown as Worker).postMessage({ name: data, fields }, fields.map((f) => f.buffer as ArrayBuffer))
})
