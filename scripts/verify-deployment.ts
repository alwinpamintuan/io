import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { canonicalUrl, SEO_PAGES, SITE_URL, SOCIAL_IMAGE } from '../src/seo/pages.ts';
import { escapeHtml, renderMetadata } from '../src/seo/render.ts';

// Match Pages' case-sensitive paths even when verifying on Windows.
const files = new Set(readdirSync('dist', { recursive: true, encoding: 'utf8' }).map(path => path.split(sep).join('/')));
const routes = SEO_PAGES.map(canonicalUrl).sort();
const checked = new Set<string>();

function artifact(url: string): string {
  assert(url.startsWith(SITE_URL), `Outside deployment at ${SITE_URL}: ${url}`);
  const path = new URL(url).pathname.slice(new URL(SITE_URL).pathname.length);
  const file = join('dist', path);
  assert(files.has(path), `Missing artifact: ${url}`);
  const stat = statSync(file);
  assert(stat.isFile() && stat.size, `Expected a nonempty file: ${url}`);
  return file;
}

function checkAsset(ref: string, base: string) {
  if (ref.startsWith('data:')) return;
  const url = new URL(ref, base).href;
  if (checked.has(url)) return;
  const file = artifact(url);
  checked.add(url);
  // Follow Vite's quoted chunk names and import.meta.url assets without executing the bundle.
  if (file.endsWith('.js')) {
    const references = /(["'`])([^"'`\s]+?\.(?:js|css|bin|mp3))\1/g;
    for (const match of readFileSync(file, 'utf8').matchAll(references)) checkAsset(match[2]!, url);
  } else if (file.endsWith('.css')) {
    for (const match of readFileSync(file, 'utf8').matchAll(/url\(["']?([^"')]+)["']?\)/g)) checkAsset(match[1]!, url);
  }
}

const sitemap = readFileSync(artifact(`${SITE_URL}sitemap.xml`), 'utf8');
assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]).sort(), routes);
const robots = readFileSync(artifact(`${SITE_URL}robots.txt`), 'utf8');
assert(robots.split(/\r?\n/).includes(`Sitemap: ${SITE_URL}sitemap.xml`), 'Incorrect sitemap in robots.txt');
assert.doesNotMatch(robots, /^Disallow:\s*\//im);
checkAsset(SOCIAL_IMAGE, SITE_URL);

for (const page of SEO_PAGES) {
  const url = canonicalUrl(page);
  const html = readFileSync(artifact(`${url}index.html`), 'utf8');
  const head = html.split('</head>')[0]!;
  assert(head.includes(renderMetadata(page)), `Missing or stale SEO metadata at ${url}`);
  assert.deepEqual([...head.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(match => match[1]), [url]);
  assert(html.includes(`<h1 id="test-guide-title">${escapeHtml(page.h1)}</h1>`), `Missing guide at ${url}`);
  const links = [...html.matchAll(/<a\b[^>]*data-io-route[^>]*href="([^"]+)"/g)]
    .map(link => new URL(link[1]!, url).href);
  assert.equal(links.shift(), SITE_URL, `Incorrect overview link at ${url}`);
  assert.deepEqual(links.sort(), routes.filter(route => route !== url), `Incorrect navigation at ${url}`);
  assert.match(head, /<script type="module"[^>]* src="[^"]+\.js"/, `Missing module at ${url}`);
  assert.match(head, /<link rel="stylesheet"[^>]* href="[^"]+\.css"/, `Missing stylesheet at ${url}`);
  for (const match of html.matchAll(/\s(?:src|href)="([^"]+)"/g)) {
    if (!routes.includes(new URL(match[1]!, url).href)) checkAsset(match[1]!, url);
  }
}

console.log(`Verified ${routes.length} pages, ${checked.size} assets, sitemap and robots.txt at ${SITE_URL}`);
