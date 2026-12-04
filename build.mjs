import { cp, lstat, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = await realpath(fileURLToPath(new URL('.', import.meta.url)))
const output = join(root, 'dist')
const readJson = async (name) => JSON.parse(await readFile(join(root, name), 'utf8'))
const [site, input] = await Promise.all([readJson('site.json'), readJson('posts.json')])
const live = Boolean(process.env.SITE_URL)
const baseUrl = live ? new URL(process.env.SITE_URL) : null
const storefront = new URL(site.storefront)

if (live && (baseUrl.protocol !== 'https:' || baseUrl.href !== `${baseUrl.origin}/`)) {
  throw new Error('SITE_URL must be an HTTPS origin on the production domain.')
}
if (storefront.origin !== 'https://www.amazon.de' || !storefront.pathname.startsWith('/shop/') || storefront.username || storefront.password) {
  throw new Error('Set the storefront to its Amazon.de shop URL.')
}

const posts = input.filter((post) => live
  ? post.published === true && post.demo !== true
  : post.demo === true)

if (posts.length === 0) throw new Error('Add at least one approved post before publishing.')

const identifiers = new Set()
const assets = new Set()
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
for (const post of posts) {
  if (typeof post.slug !== 'string' || typeof post.image !== 'string' || !slugPattern.test(post.slug) || !slugPattern.test(post.image) || identifiers.has(post.slug)) {
    throw new Error(`Invalid or duplicate post slug or image name: ${post.slug}`)
  }
  identifiers.add(post.slug)
  const copy = [post.title, post.description, post.category, post.imageAlt]
  if (!Array.isArray(post.paragraphs) || post.paragraphs.length === 0 || !copy.concat(post.paragraphs).every((value) => typeof value === 'string' && value.trim())) {
    throw new Error(`Missing post copy: ${post.slug}`)
  }
  const date = new Date(post.date)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(post.date) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== post.date) {
    throw new Error(`Invalid post date: ${post.slug}`)
  }
  if (live) {
    const source = new URL(post.sourceUrl)
    if (source.origin !== storefront.origin || source.username || source.password) {
      throw new Error(`Use a direct amazon.de storefront post URL: ${post.slug}`)
    }
  }
  for (const width of [640, 1280]) {
    const file = `${post.image}-${width}.webp`
    if (!(await lstat(join(root, 'assets', file))).isFile()) throw new Error(`Expected a regular image file: ${file}`)
    assets.add(file)
  }
}
posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug))

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const html = (value) => String(value).replace(/[&<>"']/g, (character) => entities[character])
const dateLabel = new Intl.DateTimeFormat(site.language, { dateStyle: 'long', timeZone: 'UTC' })
const dateTag = (post) => `<time datetime="${post.date}">${dateLabel.format(new Date(post.date))}</time>`
const postPath = (post) => `posts/${post.slug}/`
const absolute = (path) => new URL(path, baseUrl).href

function picture(post, prefix, sizes, priority = false) {
  const asset = `${prefix}assets/${post.image}`
  const loading = priority ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'
  const framing = post.outfitDetail === true ? ' class="outfit-detail"' : ''
  return `<img${framing} src="${asset}-640.webp" srcset="${asset}-640.webp 640w, ${asset}-1280.webp 1280w"
    sizes="${sizes}" width="1280" height="853" alt="${html(post.imageAlt)}" ${loading}>`
}

function page({ title, description, prefix, main, path = '', post }) {
  const canonical = live ? `<link rel="canonical" href="${html(absolute(path))}">` : '<meta name="robots" content="noindex, nofollow">'
  const share = live && post ? `
  <meta property="og:type" content="article">
  <meta property="og:title" content="${html(title)}">
  <meta property="og:description" content="${html(description)}">
  <meta property="og:url" content="${html(absolute(path))}">
  <meta property="og:image" content="${html(absolute(`assets/${post.image}-1280.webp`))}">
  <script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description,
    image: absolute(`assets/${post.image}-1280.webp`),
    datePublished: post.date,
    mainEntityOfPage: absolute(path),
    author: { '@type': 'Organization', name: site.name, url: absolute('') }
  }).replace(/</g, '\\u003c')}</script>` : ''
  return `<!doctype html>
<html lang="${html(site.language)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${html(title)}</title>
  <meta name="description" content="${html(description)}">
  ${canonical}${share}
  <link rel="stylesheet" href="${prefix}style.css">
</head>
<body>
  <a class="skip-link" href="#inhalt">Zum Inhalt</a>
  <header class="masthead wrap">
    <a class="wordmark" href="${prefix}">${html(site.name)}</a>
    <nav aria-label="Hauptnavigation">
      <a href="${prefix}#posts">Alle Posts</a>
      ${live ? `<a href="${html(site.storefront)}" rel="sponsored">Storefront</a>` : ''}
    </nav>
  </header>
  ${main}
  <footer class="site-footer">
    <div class="wrap footer-inner">
      <a class="wordmark" href="${prefix}">${html(site.name)}</a>
      <p>${live ? 'Als Amazon-Partner verdienen wir an qualifizierten Verkäufen.' : 'Designvorschau mit Beispielposts und KI-generierten Bildern.'}</p>
    </div>
  </footer>
</body>
</html>`
}

const [featured, ...earlier] = posts
const cards = earlier.map((post) => `
  <article class="post-card">
    <a href="${postPath(post)}">
      <div class="card-image">${picture(post, './', '(min-width: 760px) 43vw, 92vw')}</div>
      <div class="card-copy">
        <div class="post-meta"><span>${html(post.category)}</span>${dateTag(post)}</div>
        <h3>${html(post.title)}</h3>
        <p>${html(post.description)}</p>
      </div>
    </a>
  </article>`).join('')

const home = page({
  title: `${site.name} | Soft Goth & Alt Fashion`,
  description: site.description,
  prefix: './',
  main: `<main class="wrap home" id="inhalt">
    ${live ? '' : '<p class="preview-notice">Vorschau mit Beispielposts</p>'}
    <section class="featured" aria-labelledby="featured-title">
      <div class="feature-image">${picture(featured, './', '(min-width: 760px) 53vw, 92vw', true)}</div>
      <div class="feature-copy">
        <h1 id="featured-title">${html(featured.title)}</h1>
        <p>${html(featured.description)}</p>
        <a class="button" href="${postPath(featured)}">Look ansehen</a>
        <div class="post-meta feature-meta"><span>${html(featured.category)}</span>${dateTag(featured)}</div>
      </div>
    </section>
    <section id="posts" class="post-list" aria-labelledby="posts-title">
      <div class="section-heading">
        <h2 id="posts-title">Alle Posts</h2>
        <a href="${postPath(featured)}">Zum neuesten Look</a>
      </div>
      <div class="post-grid">${cards}</div>
    </section>
  </main>`
})

function article(post) {
  const prefix = '../../'
  const amazon = live ? `<aside class="source">
    <p>Werbelink. Als Amazon-Partner verdienen wir an qualifizierten Verkäufen.</p>
    <a class="button" rel="sponsored" href="${html(post.sourceUrl)}">Post auf Amazon ansehen</a>
  </aside>` : '<p class="sample-note">Beispielpost für die Designvorschau.</p>'
  return page({
    title: `${post.title} | ${site.name}`,
    description: post.description,
    path: postPath(post),
    prefix,
    post,
    main: `<main id="inhalt" class="wrap article-page">
      <a class="back-link" href="${prefix}#posts">Alle Posts</a>
      <article class="entry">
        <header class="entry-header">
          <div class="post-meta"><span>${html(post.category)}</span>${dateTag(post)}</div>
          <h1>${html(post.title)}</h1>
          <p>${html(post.description)}</p>
        </header>
        <div class="entry-image">${picture(post, prefix, '(min-width: 1000px) 880px, 92vw', true)}</div>
        <div class="entry-copy">${post.paragraphs.map((paragraph) => `<p>${html(paragraph)}</p>`).join('\n')}${amazon}</div>
      </article>
    </main>`
  })
}

const pages = new Map([['index.html', home], ...posts.map((post) => [`${postPath(post)}index.html`, article(post)])])
if (live) {
  const urls = ['', ...posts.map(postPath)].map((path) => `<url><loc>${html(absolute(path))}</loc></url>`)
  pages.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`)
  pages.set('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${absolute('sitemap.xml')}\n`)
}

// dist is disposable output. Refuse an alias before removing a previous build.
const existing = await lstat(output).catch((error) => {
  if (error.code !== 'ENOENT') throw error
  return null
})
if (existing && (!existing.isDirectory() || existing.isSymbolicLink() || relative(root, await realpath(output)) !== 'dist')) {
  throw new Error('Build output must be the dist directory within this project.')
}
if (existing) await rm(output, { recursive: true })
await mkdir(output)
await mkdir(join(output, 'assets'))
for (const [file, contents] of pages) {
  const destination = resolve(output, file)
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(destination, contents)
}
await Promise.all([
  writeFile(join(output, '.nojekyll'), ''),
  cp(join(root, 'style.css'), join(output, 'style.css')),
  cp(join(root, 'tokens.css'), join(output, 'tokens.css')),
  cp(join(root, 'fonts'), join(output, 'fonts'), { recursive: true }),
  ...[...assets].map((file) => cp(join(root, 'assets', file), join(output, 'assets', file)))
])
console.log(`Built ${posts.length} ${live ? 'approved' : 'preview'} posts in dist.`)
