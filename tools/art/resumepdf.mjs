// Prints the resume PDFs from their sources.
//   npm run resume                     prints them, then makes the preview pictures again (tools/art/resume.mjs)
//   node tools/art/resumepdf.mjs [--from <dir>]
// The sources are private and not part of this repository: ResumeForge backups in tasks/resume/ (or --from).
// Without them there is nothing to print and the PDF in public/resume/ stays as it is; the site's build never
// needs them. The site offers the one for software.
// Each page is printed by the installed Chrome and read back: one Letter page, the title, every link, and the
// same words in the same order, or nothing is written. A page that has not changed is not written either.
import { chromium } from 'playwright-core'
import { createRequire } from 'node:module'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resumePage } from './resumepage.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const fromAt = process.argv.indexOf('--from')
const from = fromAt > 0 ? process.argv[fromAt + 1] : join(root, 'tasks', 'resume')
const { resume } = JSON.parse(readFileSync(join(root, 'public', 'data', 'portfolio.json'), 'utf8'))

const prints = (existsSync(from) ? readdirSync(from) : [])
  .filter((name) => /^resumeforge-[a-z]+\.json$/.test(name))
  .map((source) => {
    const kind = source.slice('resumeforge-'.length, -'.json'.length)
    const copy = join(from, `Bahjat_Abdulrahman_Resume_${kind[0].toUpperCase()}${kind.slice(1)}.pdf`)
    return { source, to: kind === 'software' ? [join(root, 'public', resume.pdf), copy] : [copy] }
  })
if (prints.length === 0) {
  console.log(`resume: no sources in ${from}; the PDF in public/resume/ stays as it is`)
  process.exit(0)
}

const kit = pathToFileURL(dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))).href
const { getDocument } = await import(`${kit}/legacy/build/pdf.mjs`)

/** Case, spaces and list bullets aside: headings print in capitals and long lines wrap. */
const fold = (text) => text.replace(/[\s\u2022]/g, '').toLowerCase()

async function problems(bytes, page) {
  const doc = await getDocument({ data: new Uint8Array(bytes), standardFontDataUrl: `${kit}/standard_fonts/`, verbosity: 0 }).promise
  const sheet = await doc.getPage(1)
  const { info } = await doc.getMetadata()
  const links = (await sheet.getAnnotations()).filter((a) => a.subtype === 'Link').map((a) => a.url)
  const text = (await sheet.getTextContent()).items.map((item) => item.str).join('')
  return [
    doc.numPages !== 1 && `${doc.numPages} pages instead of one`,
    sheet.view.join() !== '0,0,612,792' && `the sheet is ${sheet.view.slice(2).join(' by ')} points, not Letter`,
    info.Title !== page.title && `the title is "${info.Title}"`,
    !(await doc.getMarkInfo())?.get('Marked') && 'it is not tagged for screen readers',
    !bytes.includes('+Calibri') && 'Calibri is not installed here, so another font was used',
    links.join() !== page.links.join() && `its links are ${links.join(', ')}`,
    fold(text) !== fold(page.text) && 'its words are not the words of the page, in order',
  ].filter(Boolean)
}

const undated = (bytes) => bytes.toString('latin1').replace(/\/(Creation|Mod)Date \([^)]*\)/g, '')

function write(file, bytes) {
  try {
    if (existsSync(file) && undated(readFileSync(file)) === undated(bytes)) return console.log(`  ${file}: unchanged`)
    writeFileSync(file, bytes)
  } catch (error) {
    if (error.code !== 'EPERM' && error.code !== 'EBUSY') throw error
    throw new Error(`${file} is open in another program: close it and run this again`)
  }
  console.log(`  ${file}: written, ${Math.round(bytes.length / 1024)} KB`)
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] })
try {
  const page = await browser.newPage()
  for (const { source, to } of prints) {
    console.log(`resume: ${source}`)
    await page.setContent(resumePage(JSON.parse(readFileSync(join(from, source), 'utf8'))))
    const asked = await page.evaluate(() => ({ title: document.title, text: document.body.innerText, links: [...document.links].map((a) => a.href) }))
    const bytes = await page.pdf({ preferCSSPageSize: true, tagged: true })
    const wrong = await problems(bytes, asked)
    if (wrong.length) throw new Error(`not written: ${wrong.join('; ')}`)
    for (const file of to) write(file, bytes)
  }
} catch (error) {
  console.error(`resume: ${error.message}`)
  process.exitCode = 1
} finally {
  await browser.close()
}
