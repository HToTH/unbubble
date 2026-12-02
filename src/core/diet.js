import { CATEGORY_RULES } from '../shared/defaults.js';

export function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createEmptyDayStats(dayKey = getTodayKey()) {
  return {
    date: dayKey,
    activeSeconds: 0,
    tweetsViewed: 0,
    tweetsFolded: 0,
    forYouBlocked: 0,
    promotedHidden: 0,
    snoozeCount: 0,
    categories: {},
    topTopics: {}
  };
}

export function classifyTweetCategory(text) {
  if (!text || typeof text !== 'string') return 'other';
  const lower = text.toLowerCase();

  let bestId = 'other';
  let bestScore = 0;

  for (const rule of CATEGORY_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (kw.length <= 3 && /^[a-z0-9]+$/.test(kw)) {
        // Word boundary check for short ASCII acronyms like ai, btc, ui, ux, nba
        const re = new RegExp(`\\b${kw}\\b`, 'i');
        if (re.test(lower)) score += 2;
      } else if (lower.includes(kw)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = rule.id;
    }
  }

  return bestId;
}

export function getCategoryMeta(categoryId) {
  const found = CATEGORY_RULES.find((r) => r.id === categoryId);
  if (found) return found;
  return { id: 'other', label: '其他 / 综合', color: '#64748b' };
}

/**
 * Computes normalized Shannon Entropy (0 - 100) across viewed categories.
 * 100 = perfectly balanced information diet across multiple domains.
 * Low score (< 45) = strong filter bubble / echo chamber risk.
 */
export function computeDiversityScore(categoryCounts = {}) {
  const entries = Object.entries(categoryCounts).filter(([, v]) => v > 0);
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  if (total === 0) return { score: 100, dominant: null, total: 0, breakdown: [] };

  let entropy = 0;
  for (const [, count] of entries) {
    const p = count / total;
    entropy -= p * Math.log2(p);
  }

  // Normalize against max possible diversity of 5 meaningful categories (log2(5))
  const maxEntropy = Math.log2(Math.max(5, entries.length));
  const rawScore = Math.round(Math.min(1, entropy / maxEntropy) * 100);

  const breakdown = entries
    .map(([id, count]) => ({
      ...getCategoryMeta(id),
      count,
      ratio: count / total,
      percent: Math.round((count / total) * 100)
    }))
    .sort((a, b) => b.count - a.count);

  const dominant = breakdown[0] || null;
  const bubbleWarning = total >= 8 && dominant && dominant.ratio >= 0.58;

  return {
    score: rawScore,
    dominant,
    total,
    bubbleWarning,
    breakdown
  };
}

export function pruneOldStats(statsByDay = {}, keepDays = 14) {
  const keys = Object.keys(statsByDay).sort();
  if (keys.length <= keepDays) return statsByDay;
  const keep = new Set(keys.slice(-keepDays));
  const pruned = {};
  for (const k of keys) {
    if (keep.has(k)) pruned[k] = statsByDay[k];
  }
  return pruned;
}
