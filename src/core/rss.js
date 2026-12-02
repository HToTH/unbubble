// Lightweight zero-dependency RSS 2.0 & Atom parser (works in Service Worker & Node without DOMParser)

function decodeXmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function extractAtomLink(block) {
  const alt = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i)
    || block.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["'][^>]*\/?>/i)
    || block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  return alt ? decodeXmlEntities(alt[1]) : '';
}

export function parseFeedXml(xmlText, sourceMeta = {}) {
  if (!xmlText || typeof xmlText !== 'string') return [];

  const items = [];
  const rssMatches = xmlText.match(/<item\b[\s\S]*?<\/item>/gi) || [];

  if (rssMatches.length > 0) {
    for (const block of rssMatches.slice(0, 12)) {
      const title = extractTag(block, 'title');
      const link = extractTag(block, 'link') || extractTag(block, 'guid');
      const pubDate = extractTag(block, 'pubDate') || extractTag(block, 'dc:date');
      if (title && link && /^https?:\/\//i.test(link)) {
        items.push({
          title,
          link,
          publishedAt: pubDate ? Date.parse(pubDate) || Date.now() : Date.now(),
          sourceName: sourceMeta.name || 'RSS',
          category: sourceMeta.category || '跨领域阅读'
        });
      }
    }
    return items;
  }

  // Fallback: Atom <entry>
  const atomMatches = xmlText.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
  for (const block of atomMatches.slice(0, 12)) {
    const title = extractTag(block, 'title');
    const link = extractAtomLink(block);
    const updated = extractTag(block, 'published') || extractTag(block, 'updated');
    if (title && link && /^https?:\/\//i.test(link)) {
      items.push({
        title,
        link,
        publishedAt: updated ? Date.parse(updated) || Date.now() : Date.now(),
        sourceName: sourceMeta.name || 'Atom',
        category: sourceMeta.category || '跨领域阅读'
      });
    }
  }

  return items;
}

/**
 * Interleaves items across different categories/sources so the user gets genuine cross-domain serendipity.
 */
export function selectDiverseItems(allItems = [], count = 6, seedOffset = 0) {
  if (!Array.isArray(allItems) || allItems.length === 0) return [];

  const byCategory = new Map();
  for (const item of allItems) {
    const key = item.category || item.sourceName || 'general';
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key).push(item);
  }

  const buckets = [...byCategory.values()];
  const result = [];
  const seenLinks = new Set();
  let round = 0;

  while (result.length < count && round < 20) {
    let addedInRound = false;
    for (let i = 0; i < buckets.length && result.length < count; i++) {
      const bucket = buckets[(i + seedOffset) % buckets.length];
      if (bucket.length === 0) continue;
      const idx = (round + seedOffset) % bucket.length;
      const candidate = bucket[idx];
      if (candidate && !seenLinks.has(candidate.link)) {
        seenLinks.add(candidate.link);
        result.push(candidate);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
    round++;
  }

  return result;
}
