// Company dev docs: crawl a docs site, split it into chunks, and find the
// chunks most relevant to each question (keyword search, BM25 scoring).
//
// Order of attempts:
//   1. /llms-full.txt  — many docs sites publish their whole docs as one text file for AI tools
//   2. /llms.txt       — a list of doc page links; we crawl those
//   3. Normal crawl    — follow links under the URL you gave, up to MAX_PAGES

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

const here = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.join(here, 'docs-cache.json');

const MAX_PAGES = 60;
const CONCURRENCY = 5;
const CHUNK_CHARS = 1500;
const MAX_TOTAL_CHARS = 3_000_000;
const USER_AGENT = 'CallCopilot/0.3 (personal docs reader)';

let state = null; // { url, source, pages, chunks, loadedAt }
let index = null; // search index over state.chunks
// (the saved docs from last time are loaded at the bottom of this file)

// ---------- Public API ----------

export function docsStatus() {
  if (!state) return { loaded: false };
  return {
    loaded: true,
    url: state.url,
    source: state.source,
    pages: state.pages,
    chunks: state.chunks.length,
    loadedAt: state.loadedAt,
  };
}

export function clearDocs() {
  state = null;
  index = null;
  try {
    fs.unlinkSync(CACHE_FILE);
  } catch {}
}

export async function loadDocs(inputUrl) {
  const start = normalizeUrl(inputUrl);
  console.log(`Loading docs from ${start.href}`);

  let result = await tryLlmsFull(start);
  if (!result) result = await tryLlmsIndex(start);
  if (!result) result = await crawl(start);

  if (!result.pages.length || totalChars(result.pages) < 500) {
    throw new Error(
      'Found almost no text. This docs site probably loads its content with JavaScript. Try a different docs URL (e.g. the API reference page) or check if the site has /llms.txt.'
    );
  }

  const chunks = result.pages.flatMap((page) => chunkPage(page));
  state = {
    url: start.href,
    source: result.source,
    pages: result.pages.length,
    chunks,
    loadedAt: new Date().toISOString(),
  };
  index = buildIndex(chunks);
  saveCache(state);

  console.log(`Docs loaded: ${state.pages} pages, ${chunks.length} chunks (via ${state.source})`);
  return docsStatus();
}

/** Returns the most relevant doc excerpts for a question, formatted for the prompt. */
export function searchDocs(query, k = 5) {
  if (!index) return '';
  const hits = bm25(index, query, k);
  console.log(`  docs matched: ${hits.length ? [...new Set(hits.map((h) => h.chunk.title))].join(' | ') : 'none'}`);
  return hits
    .map(({ chunk }) => `<excerpt title="${escapeAttr(chunk.title)}" url="${chunk.url}">\n${chunk.text}\n</excerpt>`)
    .join('\n\n');
}

// ---------- Fetching ----------

async function fetchPage(url) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,text/plain,text/markdown;q=0.9,*/*;q=0.5' },
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || '';
    if (!/text\/|markdown|html/i.test(type)) return null;
    return { url: res.url, type, body: await res.text() };
  } catch {
    return null;
  }
}

async function tryLlmsFull(start) {
  const page = await fetchPage(new URL('/llms-full.txt', start.origin));
  if (!page || /html/i.test(page.type) || page.body.length < 2000) return null;
  const text = page.body.slice(0, MAX_TOTAL_CHARS);
  return { source: 'llms-full.txt', pages: splitMarkdownPages(text, page.url) };
}

async function tryLlmsIndex(start) {
  const page = await fetchPage(new URL('/llms.txt', start.origin));
  if (!page || /html/i.test(page.type)) return null;

  const links = [...page.body.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)]
    .map((m) => m[1])
    .filter((href) => {
      try {
        return new URL(href).origin === start.origin;
      } catch {
        return false;
      }
    });
  if (links.length < 3) return null;

  const pages = await fetchMany([...new Set(links)].slice(0, MAX_PAGES));
  if (!pages.length) return null;
  return { source: 'llms.txt', pages };
}

async function crawl(start) {
  // Stay within the folder of the URL given, e.g. /docs/ for /docs/getting-started
  const prefix = start.pathname.endsWith('/')
    ? start.pathname
    : start.pathname.slice(0, start.pathname.lastIndexOf('/') + 1) || '/';

  const seen = new Set([start.href]);
  const queue = [start.href];
  const pages = [];
  let total = 0;

  while (queue.length && pages.length < MAX_PAGES && total < MAX_TOTAL_CHARS) {
    const batch = queue.splice(0, CONCURRENCY);
    const fetched = await Promise.all(batch.map(fetchPage));

    for (const page of fetched) {
      if (!page || pages.length >= MAX_PAGES) continue;
      const parsed = parsePage(page);
      if (parsed.text.length > 100) {
        pages.push(parsed);
        total += parsed.text.length;
      }
      for (const link of parsed.links) {
        const url = new URL(link);
        if (url.origin !== start.origin || !url.pathname.startsWith(prefix)) continue;
        if (/\.(png|jpe?g|gif|svg|pdf|zip|css|js|ico|woff2?)$/i.test(url.pathname)) continue;
        if (!seen.has(url.href)) {
          seen.add(url.href);
          queue.push(url.href);
        }
      }
    }
  }

  return { source: 'crawl', pages };
}

async function fetchMany(urls) {
  const pages = [];
  for (let i = 0; i < urls.length; i += CONCURRENCY) {
    const fetched = await Promise.all(urls.slice(i, i + CONCURRENCY).map(fetchPage));
    for (const page of fetched) {
      if (!page) continue;
      const parsed = /html/i.test(page.type)
        ? parsePage(page)
        : { url: page.url, title: titleFromMarkdown(page.body) || page.url, text: page.body, links: [] };
      if (parsed.text.length > 100) pages.push(parsed);
    }
  }
  return pages;
}

// ---------- Parsing ----------

function parsePage({ url, type, body }) {
  if (!/html/i.test(type)) {
    return { url, title: titleFromMarkdown(body) || url, text: body.trim(), links: [] };
  }

  const $ = cheerio.load(body);
  const links = [];
  $('a[href]').each((_, el) => {
    try {
      const href = new URL($(el).attr('href'), url);
      if (!/^https?:$/.test(href.protocol)) return;
      href.hash = '';
      href.search = '';
      links.push(href.href);
    } catch {}
  });

  const title = ($('h1').first().text() || $('title').text() || url).trim();

  $('script, style, noscript, svg, nav, footer, header, aside, iframe, form').remove();
  // Put line breaks after block elements so words don't run together
  $('p, li, h1, h2, h3, h4, h5, h6, pre, tr, br, div, section, dt, dd, blockquote').each((_, el) => {
    $(el).append('\n');
  });

  const root = $('main').first().length ? $('main').first() : $('article').first().length ? $('article').first() : $('body');
  const text = root
    .text()
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

  return { url, title, text, links };
}

function splitMarkdownPages(text, url) {
  // Split llms-full.txt into sections at headings, ignoring "#" lines inside code blocks
  const sections = [];
  let title = 'Docs';
  let lines = [];
  let inCode = false;

  const flush = () => {
    const body = lines.join('\n').trim();
    if (body.length > 100) sections.push({ url, title, text: `${title}\n${body}` });
    lines = [];
  };

  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const heading = !inCode && line.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      flush();
      title = heading[1].trim();
    } else {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

function titleFromMarkdown(text) {
  return text.match(/^#{1,2}\s+(.+)$/m)?.[1]?.trim() || '';
}

function chunkPage(page) {
  const chunks = [];
  let current = '';
  for (const para of page.text.split(/\n+/)) {
    if (current && current.length + para.length > CHUNK_CHARS) {
      chunks.push(current);
      current = '';
    }
    current = current ? `${current}\n${para}` : para;
    while (current.length > CHUNK_CHARS * 2) {
      chunks.push(current.slice(0, CHUNK_CHARS));
      current = current.slice(CHUNK_CHARS);
    }
  }
  if (current) chunks.push(current);
  return chunks.map((text) => ({ url: page.url, title: page.title, text }));
}

// ---------- Search (BM25) ----------

const STOPWORDS = new Set(
  'a an and are as at be but by can could do does for from had has have how i if in into is it its me my of on or our so that the their them then there these they this to us was we what when where which who why will with would you your about tell walk describe explain'.split(
    ' '
  )
);

// Light stemming so "stablecoins" matches "stablecoin", "payouts" matches "payout"
function stem(token) {
  return token.length > 4 && token.endsWith('s') && !token.endsWith('ss') ? token.slice(0, -1) : token;
}

function tokenize(text) {
  const words = (text.toLowerCase().match(/[a-z0-9_]+/g) || []).filter((t) => t.length > 1);
  const tokens = words.filter((t) => !STOPWORDS.has(t)).map(stem);
  // Also add joined word pairs so "stable coin" matches "stablecoin", "pay out" matches "payout"
  for (let i = 0; i < words.length - 1; i++) {
    if (STOPWORDS.has(words[i]) || STOPWORDS.has(words[i + 1])) continue;
    tokens.push(stem(words[i] + words[i + 1]));
  }
  return tokens;
}

function buildIndex(chunks) {
  const docs = chunks.map((chunk) => {
    const tokens = tokenize(`${chunk.title} ${chunk.text}`);
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    return { chunk, tf, length: tokens.length };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const avgLength = docs.reduce((sum, d) => sum + d.length, 0) / (docs.length || 1);
  return { docs, df, avgLength };
}

function bm25({ docs, df, avgLength }, query, k) {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length) return [];
  const N = docs.length;
  const k1 = 1.2;
  const b = 0.75;

  return docs
    .map((d) => {
      let score = 0;
      for (const t of terms) {
        const f = d.tf.get(t);
        if (!f) continue;
        const idf = Math.log(1 + (N - df.get(t) + 0.5) / (df.get(t) + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgLength)));
      }
      return { chunk: d.chunk, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

// ---------- Helpers ----------

function normalizeUrl(input) {
  let value = String(input || '').trim();
  if (!value) throw new Error('Enter a docs URL.');
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  const url = new URL(value);
  if (!/^https?:$/.test(url.protocol)) throw new Error('Only http(s) URLs are supported.');
  url.hash = '';
  return url;
}

function totalChars(pages) {
  return pages.reduce((sum, p) => sum + p.text.length, 0);
}

function escapeAttr(s) {
  return String(s).replace(/"/g, "'");
}

function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function saveCache(data) {
  try {
    fs.writeFileSync(CACHE_FILE, JSON.stringify(data));
  } catch (err) {
    console.warn('Could not save docs cache:', err.message);
  }
}

// Restore docs saved from the last session
state = loadCache();
if (state) index = buildIndex(state.chunks);
