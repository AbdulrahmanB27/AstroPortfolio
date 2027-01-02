import type { Field } from './fields.worker'

type Numbers = Float32Array | Uint8Array<ArrayBuffer>
let worker: Worker | null = null
/** The worker could not be loaded, or fell over: it answers nobody any more. */
let lost = false
const wanted = new Map<Field, { done: (fields: Numbers[]) => void; failed: (why: Error) => void }>()

function start() {
  const started = new Worker(new URL('./fields.worker.ts', import.meta.url), { type: 'module' })
  started.onmessage = ({ data }: MessageEvent<{ name: Field; fields: Numbers[] }>) => {
    wanted.get(data.name)?.done(data.fields)
    wanted.delete(data.name)
    // each is asked for once, and the grain last
    if (data.name === 'grain') started.terminate()
  }
  started.onerror = () => {
    lost = true
    for (const { failed } of wanted.values()) failed(new Error('no worker'))
    wanted.clear()
  }
  return started
}

/** Have one of fields.ts worked out beside the page. Rejects where that cannot be done: work it out here then. */
export function beside<T extends Numbers>(name: Field): Promise<T[]> {
  return new Promise((done, failed) => {
    if (lost) return failed(new Error('no worker'))
    worker ??= start()
    wanted.set(name, { done: done as (fields: Numbers[]) => void, failed })
    worker.postMessage(name)
  })
}
