import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, 'dist');

const entries = [
  'index.html',
  '404.html',
  'privacy.html',
  'delete-account.html',
  'terms.html',
  'contact.html',
  'dog-water-calculator.html',
  'puppy-potty-training.html',
  'dog-vaccination-schedule.html',
  'dog-sitter-checklist.html',
  'dog-walking-guide.html',
  'dog-vet-signs.html',
  'app-ads.txt',
  'robots.txt',
  'sitemap.xml',
  'site.webmanifest',
  'e7b49a1c3f8d4e2a9b6c1d8f5a3e7b24.txt',
  'favicon.svg',
  'favicon.png',
  'favicon.ico',
  'apple-touch-icon.png',
  '_redirects',
  '_headers',
  'translations.js',
  'guides-translations.js',
  'css',
  'images',
];

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function escapeHtmlAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function lookup(obj, dotPath) {
  return dotPath.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function applyCommonTags(html, t) {
  // Pre-render data-i18n innerHTML
  html = html.replace(
    /<([a-z0-9]+)([^>]*?\bdata-i18n="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/gi,
    (full, tag, attrs, key) => {
      const val = lookup(t, key);
      return typeof val === 'string' ? `<${tag}${attrs}>${val}</${tag}>` : full;
    }
  );
  // Pre-render data-i18n-href
  html = html.replace(
    /href="[^"]*"([^>]*?\bdata-i18n-href="([^"]+)")/gi,
    (full, rest, key) => {
      const val = lookup(t, key);
      return typeof val === 'string' ? `href="${escapeHtmlAttr(val)}"${rest}` : full;
    }
  );
  // Pre-render data-i18n-alt
  html = html.replace(
    /alt="[^"]*"([^>]*?\bdata-i18n-alt="([^"]+)")/gi,
    (full, rest, key) => {
      const val = lookup(t, key);
      return typeof val === 'string' ? `alt="${escapeHtmlAttr(val)}"${rest}` : full;
    }
  );
  return html;
}

function preRenderHomePage(baseHtml, t, lang) {
  const canonicalUrl = `https://trotkin.com/${lang}`;
  const seoTitle = t.seo?.title || 'Trotkin: Dog Care & Health Log';
  const seoDesc = t.seo?.description || '';

  let html = baseHtml;
  html = html.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`);
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtmlAttr(seoTitle)}</title>`);
  html = html.replace(/<meta name="description" content="[^"]*"\/>/, `<meta name="description" content="${escapeHtmlAttr(seoDesc)}"/>`);
  html = html.replace(/<link rel="canonical" href="[^"]*"\/>/, `<link rel="canonical" href="${canonicalUrl}"/>`);
  html = html.replace(/<meta property="og:title" content="[^"]*"\/>/, `<meta property="og:title" content="${escapeHtmlAttr(seoTitle)}"/>`);
  html = html.replace(/<meta property="og:description" content="[^"]*"\/>/, `<meta property="og:description" content="${escapeHtmlAttr(seoDesc)}"/>`);
  html = html.replace(/<meta property="og:url" content="[^"]*"\/>/, `<meta property="og:url" content="${canonicalUrl}"/>`);
  html = html.replace(/<meta name="twitter:title" content="[^"]*"\/>/, `<meta name="twitter:title" content="${escapeHtmlAttr(seoTitle)}"/>`);
  html = html.replace(/<meta name="twitter:description" content="[^"]*"\/>/, `<meta name="twitter:description" content="${escapeHtmlAttr(seoDesc)}"/>`);

  html = html.replace(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    (_, rawJson) => {
      try {
        const ld = JSON.parse(rawJson);
        if (Array.isArray(ld['@graph'])) {
          for (const node of ld['@graph']) {
            if (node['@type'] === 'SoftwareApplication') {
              node.name = seoTitle;
              node.description = seoDesc;
              node.url = canonicalUrl;
            } else if (node['@type'] === 'WebSite') {
              node.url = canonicalUrl;
            } else if (node['@type'] === 'FAQPage' && Array.isArray(node.mainEntity) && t.faq) {
              const keys = [['q1', 'a1'], ['q2', 'a2'], ['q3', 'a3'], ['q4', 'a4']];
              node.mainEntity.forEach((item, idx) => {
                const pair = keys[idx];
                if (pair && t.faq[pair[0]] && t.faq[pair[1]]) {
                  item.name = t.faq[pair[0]];
                  if (item.acceptedAnswer) item.acceptedAnswer.text = t.faq[pair[1]];
                }
              });
            }
          }
        }
        return `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
      } catch {
        return `<script type="application/ld+json">${rawJson}</script>`;
      }
    }
  );

  return applyCommonTags(html, t);
}

function preRenderGuidePage(baseHtml, t, lang, slug, guideKey) {
  const g = t[guideKey] || {};
  const canonicalUrl = `https://trotkin.com/${lang}/${slug}`;
  const homePath = lang === 'fr' ? '/' : `/${lang}`;
  const homeUrl = lang === 'fr' ? 'https://trotkin.com/' : `https://trotkin.com/${lang}`;
  const seoTitle = g.seoTitle || g.h1 || 'Trotkin';
  const seoDesc = g.seoDesc || g.subtitle || '';

  let html = baseHtml;
  html = html.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`);
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtmlAttr(seoTitle)}</title>`);
  html = html.replace(/<meta name="description" content="[^"]*"\/>/, `<meta name="description" content="${escapeHtmlAttr(seoDesc)}"/>`);
  html = html.replace(/<link rel="canonical" href="[^"]*"\/>/, `<link rel="canonical" href="${canonicalUrl}"/>`);
  html = html.replace(/<meta property="og:title" content="[^"]*"\/>/, `<meta property="og:title" content="${escapeHtmlAttr(seoTitle)}"/>`);
  html = html.replace(/<meta property="og:description" content="[^"]*"\/>/, `<meta property="og:description" content="${escapeHtmlAttr(seoDesc)}"/>`);
  html = html.replace(/<meta property="og:url" content="[^"]*"\/>/, `<meta property="og:url" content="${canonicalUrl}"/>`);
  html = html.replace(/<meta name="twitter:title" content="[^"]*"\/>/, `<meta name="twitter:title" content="${escapeHtmlAttr(seoTitle)}"/>`);
  html = html.replace(/<meta name="twitter:description" content="[^"]*"\/>/, `<meta name="twitter:description" content="${escapeHtmlAttr(seoDesc)}"/>`);

  // Localized JSON-LD
  html = html.replace(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    (_, rawJson) => {
      try {
        const ld = JSON.parse(rawJson);
        if (Array.isArray(ld['@graph'])) {
          for (const node of ld['@graph']) {
            if (node['@type'] === 'WebApplication') {
              node.name = seoTitle;
              node.description = seoDesc;
              node.url = canonicalUrl;
            } else if (node['@type'] === 'BreadcrumbList' && Array.isArray(node.itemListElement)) {
              if (node.itemListElement[0]) node.itemListElement[0].item = homeUrl;
              if (node.itemListElement[1]) {
                node.itemListElement[1].name = seoTitle;
                node.itemListElement[1].item = canonicalUrl;
              }
            } else if (node['@type'] === 'FAQPage' && Array.isArray(node.mainEntity)) {
              const faqPairs = [['faq1Q', 'faq1A'], ['faq2Q', 'faq2A'], ['faq3Q', 'faq3A']];
              node.mainEntity.forEach((item, idx) => {
                const pair = faqPairs[idx];
                if (pair && g[pair[0]] && g[pair[1]]) {
                  item.name = g[pair[0]];
                  if (item.acceptedAnswer) item.acceptedAnswer.text = g[pair[1]];
                }
              });
            }
          }
        }
        return `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
      } catch {
        return `<script type="application/ld+json">${rawJson}</script>`;
      }
    }
  );

  // Update internal guide & home cross-links to stay inside this language
  html = html.replace(/href="\/en"/g, `href="${homePath}"`);
  for (const s of ['dog-water-calculator', 'puppy-potty-training', 'dog-vaccination-schedule', 'dog-sitter-checklist', 'dog-walking-guide', 'dog-vet-signs']) {
    html = html.replace(new RegExp(`href="/${s}"`, 'g'), `href="/${lang}/${s}"`);
  }

  return applyCommonTags(html, t);
}

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

for (const entry of entries) {
  const from = join(root, entry);
  if (!(await exists(from))) {
    console.warn(`[build] skipped missing "${entry}"`);
    continue;
  }
  await cp(from, join(outDir, entry), { recursive: true });
  console.log(`[build] copied ${entry}`);
}

const baseHtml = await readFile(join(root, 'index.html'), 'utf8');
const translationsCode = await readFile(join(root, 'translations.js'), 'utf8');
const guidesTranslationsCode = await readFile(join(root, 'guides-translations.js'), 'utf8');
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(`${translationsCode}\n${guidesTranslationsCode}`, ctx);
const allTranslations = ctx.window.translations || {};

// Pre-render homepages (/en, /es, /de, /it, /pt)
for (const lang of ['en', 'es', 'de', 'it', 'pt']) {
  const t = allTranslations[lang];
  if (!t) continue;
  const localizedHtml = preRenderHomePage(baseHtml, t, lang);
  await writeFile(join(outDir, `${lang}.html`), localizedHtml, 'utf8');
  console.log(`[build] pre-rendered ${lang}.html -> /${lang}`);
}

// Pre-render localized guide pages (/fr/*, /es/*, /de/*, /it/*, /pt/*)
const guideSpecs = [
  ['dog-water-calculator', 'waterGuide'],
  ['puppy-potty-training', 'pottyGuide'],
  ['dog-vaccination-schedule', 'vaccineGuide'],
  ['dog-sitter-checklist', 'sitterGuide'],
  ['dog-walking-guide', 'walkGuide'],
  ['dog-vet-signs', 'vetGuide'],
];

for (const [slug, guideKey] of guideSpecs) {
  const guideBase = await readFile(join(root, `${slug}.html`), 'utf8');
  for (const lang of ['fr', 'es', 'de', 'it', 'pt']) {
    const t = allTranslations[lang];
    if (!t) continue;
    await mkdir(join(outDir, lang), { recursive: true });
    const localizedGuide = preRenderGuidePage(guideBase, t, lang, slug, guideKey);
    await writeFile(join(outDir, lang, `${slug}.html`), localizedGuide, 'utf8');
    console.log(`[build] pre-rendered ${lang}/${slug}.html -> /${lang}/${slug}`);
  }
}

console.log(`[build] done -> ${relative(root, outDir) || 'dist'}/`);
