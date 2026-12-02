import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeedXml, selectDiverseItems } from '../src/core/rss.js';

test('parseFeedXml parses both RSS 2.0 and Atom feeds', () => {
  const rssXml = `
    <rss version="2.0"><channel>
      <item>
        <title><![CDATA[Why Deep Thinking Needs Slow Reading &amp; Patience]]></title>
        <link>https://aeon.co/essays/slow-reading</link>
        <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
      </item>
    </channel></rss>
  `;
  const rssItems = parseFeedXml(rssXml, { name: 'Aeon', category: '人文' });
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].title, 'Why Deep Thinking Needs Slow Reading & Patience');
  assert.equal(rssItems[0].link, 'https://aeon.co/essays/slow-reading');

  const atomXml = `
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <title>New Proof in Prime Number Theory</title>
        <link rel="alternate" href="https://quantamagazine.org/prime-proof"/>
        <updated>2026-12-01T12:00:00Z</updated>
      </entry>
    </feed>
  `;
  const atomItems = parseFeedXml(atomXml, { name: 'Quanta', category: '数学' });
  assert.equal(atomItems.length, 1);
  assert.equal(atomItems[0].link, 'https://quantamagazine.org/prime-proof');
});

test('selectDiverseItems interleaves items across distinct categories', () => {
  const items = [
    { title: 'A1', link: 'https://a.com/1', category: '人文' },
    { title: 'A2', link: 'https://a.com/2', category: '人文' },
    { title: 'B1', link: 'https://b.com/1', category: '科学' },
    { title: 'C1', link: 'https://c.com/1', category: '工程' }
  ];
  const picks = selectDiverseItems(items, 3, 0);
  const categories = new Set(picks.map((p) => p.category));
  assert.equal(picks.length, 3);
  assert.equal(categories.size, 3);
});
