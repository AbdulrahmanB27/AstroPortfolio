// The resume as a web page, ready to print: a ResumeForge backup (profile and its first version) in, HTML out.
// The layout is ResumeForge's compact one. Only the fields named below are printed.
import { readFileSync } from 'node:fs'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const style = readFileSync(new URL('resumepage.css', import.meta.url), 'utf8')

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const bare = (url) => url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')
const anchor = (text, href) => `<a href="${escape(href)}">${escape(text)}</a>`
const webLink = (url) => anchor(bare(url), url)

/** Text whose bare web addresses (example.com) can be clicked. */
const withLinks = (text) => text.split(/((?:[a-z0-9-]+\.)+(?:com|org|net|dev|io)\b)/i).map((part, i) => (i % 2 ? anchor(part, `https://${part}`) : escape(part))).join('')

/** "2029-05" -> "May 2029"; a year alone stays as it is. */
function month(value = '') {
  const [, year, number] = /^(\d{4})-(\d{2})/.exec(value) ?? []
  return year ? `${MONTHS[number - 1]} ${year}` : value
}
const range = (start, end) => [month(start), month(end)].filter(Boolean).join(' – ')
const graduation = (date) => (new Date(`${date}-28`) > new Date() ? `Expected ${month(date)}` : month(date))

const row = (left, right) => `<div class="row"><span>${left}</span>${right ? `<span>${right}</span>` : ''}</div>`
const bold = (text) => `<strong>${escape(text)}</strong>`
const italic = (html) => (html ? `<em>${html}</em>` : '')
const bullets = (list) => `<ul>${list.map(({ text }) => `<li>${withLinks(text)}</li>`).join('')}</ul>`
const entry = (html) => `<div class="entry">${html}</div>`

const school = (e) => entry(
  row(bold(e.institution))
  + row(italic(escape(`${e.degree} in ${e.field}`)), italic(graduation(e.endDate)))
  + (e.coursework.length ? `<p>Relevant Coursework: ${escape(e.coursework.join(', '))}</p>` : ''))

const job = (e) => entry(
  row(bold(e.company), escape(e.location))
  + row(italic(escape(e.title)), italic(range(e.startDate, e.endDate)))
  + bullets(e.bullets))

const minorJob = (e) => entry(row(bold(e.company) + italic(` – ${escape(e.title)}`), italic(range(e.startDate, e.endDate))))

const project = (p) => entry(
  row(bold(p.name), range(p.startDate, p.endDate))
  + row(italic([escape(p.tools.join(', ')), p.url && webLink(p.url)].filter(Boolean).join(' | ')))
  + bullets(p.bullets))

const skillGroup = (s) => `<p>${bold(`${s.category}: `)}${escape(s.items.join(', '))}</p>`

const section = (title, parts) => (parts.length ? `<section><h2>${title}</h2>${parts.join('')}</section>` : '')

export function resumePage({ profile, resumeVersions: [version] }) {
  const { basics } = profile
  const sections = {
    education: () => section('Education', profile.education.map(school)),
    experience: () => section('Experience', profile.experience.filter((e) => e.bullets.length).map(job)),
    projects: () => section('Projects', profile.projects.map(project)),
    skills: () => section(version.template === 'technical' ? 'Technical Skills' : 'Skills', profile.skills.map(skillGroup)),
  }
  const shown = version.sectionOrder.filter((key) => !version.hiddenSections.includes(key) && profile[key].length)
  const unknown = shown.find((key) => !sections[key])
  if (unknown) throw new Error(`the page has no layout for the section "${unknown}"`)

  const title = `${basics.name} - Resume`
  const contact = [
    [anchor(basics.email, `mailto:${basics.email}`), escape(basics.location), webLink(basics.portfolio)],
    [webLink(basics.linkedin), webLink(basics.github)],
  ]
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escape(title)}</title><style>${style}</style></head>
<body>
<header>
<h1>${escape(basics.name)}</h1>
<p class="headline">${escape(basics.headline)}</p>
${contact.map((line) => `<p class="contact">${line.join('  |  ')}</p>`).join('\n')}
</header>
${section('Summary', [`<p>${escape(basics.summary)}</p>`])}
${shown.map((key) => sections[key]()).join('\n')}
${section('Additional Experience', profile.experience.filter((e) => !e.bullets.length).map(minorJob))}
</body>
</html>`
}
