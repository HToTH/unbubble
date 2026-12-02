import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReadingProfile,
  selectLocalBooks,
  buildBookSearchUrl
} from '../src/core/books.js';

test('buildReadingProfile detects concentrated dominant category across multi-day stats', () => {
  const allStats = {
    '2026-12-01': {
      categories: { ai_tech: 12, finance_crypto: 3 },
      topTopics: { deepseek: 5, claude: 4 }
    },
    '2026-12-02': {
      categories: { ai_tech: 8, science_humanities: 2 },
      topTopics: { deepseek: 3, agent: 6 }
    }
  };

  const profile = buildReadingProfile(allStats);
  assert.equal(profile.totalItems, 25);
  assert.equal(profile.dominant.id, 'ai_tech');
  assert.equal(profile.dominant.percent, 80);
  assert.equal(profile.isConcentrated, true);
  assert.equal(profile.topTopics[0].topic, 'deepseek');
});

test('selectLocalBooks returns distinct books with reason and thinking question, and rotates with seed', () => {
  const profile = {
    totalItems: 15,
    dominant: { id: 'ai_tech', label: 'AI / 科技', percent: 75 }
  };

  const batch0 = selectLocalBooks(profile, 2, 0);
  const batch1 = selectLocalBooks(profile, 2, 2);

  assert.equal(batch0.length, 2);
  assert.notEqual(batch0[0].title, batch0[1].title);
  assert.ok(batch0[0].reason.length > 10);
  assert.ok(batch0[0].question.length > 5);
  assert.notEqual(batch0[0].title, batch1[0].title);

  const url = buildBookSearchUrl(batch0[0]);
  assert.ok(url.startsWith('https://search.douban.com/book/subject_search?search_text='));
});
