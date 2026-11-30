import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, 'dist');

const entries = [
  'index.html',
  'privacy.html',
  'delete-account.html',
  'terms.html',
  'contact.html',
  'app-ads.txt',
  'robots.txt',
  'sitemap.xml',
  'site.webmanifest',
  'favicon.svg',
  'favicon.png',
  'favicon.ico',
  'apple-touch-icon.png',
  '_redirects',
  '_headers',
  'translations.js',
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

function preRenderLocalePage(baseHtml, t, lang) {
  const canonicalUrl = `https://trotkin.com/${lang}`;
  const seoTitle = t.seo?.title || 'Trotkin: Dog Care & Health Log';
  const seoDesc = t.seo?.description || '';

  let html = baseHtml;

  // 1. <html lang="...">
  html = html.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`);

  // 2. <title>, <meta name="description">, <link rel="canonical">, OG & Twitter meta
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtmlAttr(seoTitle)}</title>`);
  html = html.replace(
    /<meta name="description" content="[^"]*"\/>/,
    `<meta name="description" content="${escapeHtmlAttr(seoDesc)}"/>`
  );
  html = html.replace(
    /<link rel="canonical" href="[^"]*"\/>/,
    `<link rel="canonical" href="${canonicalUrl}"/>`
  );
  html = html.replace(
    /<meta property="og:title" content="[^"]*"\/>/,
    `<meta property="og:title" content="${escapeHtmlAttr(seoTitle)}"/>`
  );
  html = html.replace(
    /<meta property="og:description" content="[^"]*"\/>/,
    `<meta property="og:description" content="${escapeHtmlAttr(seoDesc)}"/>`
  );
  html = html.replace(
    /<meta property="og:url" content="[^"]*"\/>/,
    `<meta property="og:url" content="${canonicalUrl}"/>`
  );
  html = html.replace(
    /<meta name="twitter:title" content="[^"]*"\/>/,
    `<meta name="twitter:title" content="${escapeHtmlAttr(seoTitle)}"/>`
  );
  html = html.replace(
    /<meta name="twitter:description" content="[^"]*"\/>/,
    `<meta name="twitter:description" content="${escapeHtmlAttr(seoDesc)}"/>`
  );

  // 3. Localized JSON-LD block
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
              const keys = [
                ['q1', 'a1'],
                ['q2', 'a2'],
                ['q3', 'a3'],
                ['q4', 'a4'],
              ];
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

  // 4. Pre-render data-i18n element text content (all data-i18n tags in index.html are non-nested leaf elements)
  html = html.replace(
    /<([a-z0-9]+)([^>]*?\bdata-i18n="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/gi,
    (full, tag, attrs, key) => {
      const val = lookup(t, key);
      return typeof val === 'string' ? `<${tag}${attrs}>${val}</${tag}>` : full;
    }
  );

  // 5. Pre-render data-i18n-alt attributes
  html = html.replace(
    /alt="[^"]*"([^>]*?\bdata-i18n-alt="([^"]+)")/gi,
    (full, rest, key) => {
      const val = lookup(t, key);
      return typeof val === 'string' ? `alt="${escapeHtmlAttr(val)}"${rest}` : full;
    }
  );

  return html;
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

// Generate pre-rendered localized HTML pages (/en, /es, /de, /it, /pt) for clean Google indexing
const baseHtml = await readFile(join(root, 'index.html'), 'utf8');
const translationsCode = await readFile(join(root, 'translations.js'), 'utf8');
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(translationsCode, ctx);
const allTranslations = ctx.window.translations || {};

for (const lang of ['en', 'es', 'de', 'it', 'pt']) {
  const t = allTranslations[lang];
  if (!t) continue;
  const localizedHtml = preRenderLocalePage(baseHtml, t, lang);
  await writeFile(join(outDir, `${lang}.html`), localizedHtml, 'utf8');
  console.log(`[build] pre-rendered ${lang}.html -> /${lang}`);
}

console.log(`[build] done -> ${relative(root, outDir) || 'dist'}/`);
