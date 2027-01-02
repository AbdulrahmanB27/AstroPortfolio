import { vi } from 'vitest'

// The little of a page that some modules look at as they are loaded: its address, and that nothing is on it yet.
vi.stubGlobal('window', { location: { href: 'https://site.test/folder/', search: '', hash: '' } })
vi.stubGlobal('document', { baseURI: 'https://site.test/folder/', querySelector: () => null })
