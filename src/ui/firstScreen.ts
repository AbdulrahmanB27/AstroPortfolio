/**
 * The page before this code: tools/page writes the first screen, and a short script, into index.html. This code
 * takes over from them without anything moving.
 */
interface Page {
  /** The content file, already asked for. */
  content: Promise<Response>
  /** One of the site's files, by its path: fetched once however many ask for it. The first view's are already on their way. */
  file: (path: string) => Promise<ArrayBuffer>
  /** Say that something arrived or was finished, and how much of the loading is done (0 to 1). */
  progress: (share?: number) => void
  /** When that last happened (performance.now). */
  moved: number
  /** The page is being loaded again: nothing that fails now matters. */
  reloading: boolean
  /** This code has arrived and takes over. False if the page's own words have already been put in its place for good. */
  arrive: () => boolean
  /** Put the page's own plain words in place of everything, under this line. */
  words: (line: string) => void
}
/** Undefined only on the pages of tools/art, which use parts of the scene without the site round them. */
export const page = (window as unknown as { __page?: Page }).__page

/** What stands over the page's own words when they are all there is. */
export const NOT_LOADED = 'The full site could not be loaded. Here is what it says, in plain words.'

const text = (name: string) => document.querySelector(`.identity__${name}`)?.textContent ?? ''

export const firstScreen = {
  name: text('name'),
  role: text('role'),
  tagline: text('goal'),
  /** How far the loading mark's little planet has gone round, in milliseconds of its turn. */
  turned: Number(document.querySelector('.loader__orbit')?.getAnimations?.()[0]?.currentTime ?? 0),
}
