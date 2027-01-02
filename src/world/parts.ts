import { create } from 'zustand'

/**
 * The scene is got ready in parts. The loading screen lifts on the home view; the rest follows behind it, one
 * part after another in this order, and a part that someone is waiting for does not wait for its turn.
 */
const LATER = ['system', 'cockpit', 'probe'] as const
export type Part = (typeof LATER)[number]
type State = 'later' | 'coming' | 'here' | 'failed'

export const useParts = create<Record<Part, State>>(() => ({ system: 'later', cockpit: 'later', probe: 'later' }))
const stateOf = (part: Part) => useParts.getState()[part]

export const isHere = (part: Part) => stateOf(part) === 'here'

function begin(part: Part | undefined) {
  if (part && stateOf(part) === 'later') useParts.setState({ [part]: 'coming' })
}
/** Begin the next part that nobody has begun. */
export const beginNext = () => begin(LATER.find((part) => stateOf(part) === 'later'))

export function settle(part: Part, state: 'here' | 'failed') {
  useParts.setState({ [part]: state })
  beginNext()
}

/** Resolves when a part can be drawn, and has it begun now if it was still waiting for its turn. */
export function whenHere(part: Part) {
  begin(part)
  return new Promise<void>((here, failed) => {
    const look = () => {
      if (stateOf(part) === 'here') here()
      else if (stateOf(part) === 'failed') failed(new Error(`the ${part} could not be loaded`))
      else return
      stop()
    }
    const stop = useParts.subscribe(look)
    look()
  })
}

/** Resolves when nothing is left to come, whether or not all of it did. */
export const whenSettled = () => Promise.allSettled(LATER.map(whenHere))
