import { extApi, storageGet, storageSet } from '../shared/browser-api.js';
import { STORAGE_KEYS, mergeSettings } from '../shared/defaults.js';
import { createEmptyDayStats, getTodayKey, pruneOldStats } from '../core/diet.js';
import { parseFeedXml } from '../core/rss.js';
import { buildReadingProfile, selectLocalBooks } from '../core/books.js';
import { analyzeTweetBatch, summarizeFoldedTweets, recommendBooksWithAi, callLlmJson } from '../core/ai.js';

const RSS_ALARM_NAME = 'unbubble_rss_refresh';

// Serialize storage mutations to avoid concurrent tick overwrites
let storageQueue = Promise.resolve();
function enqueueStorage(task) {
  storageQueue = storageQueue.then(task, task);
  return storageQueue;
}

async function getSettings() {
  const data = await storageGet([STORAGE_KEYS.SETTINGS]);
  return mergeSettings(data[STORAGE_KEYS.SETTINGS]);
}

async function getAllStats() {
  const data = await storageGet([STORAGE_KEYS.STATS]);
  return data[STORAGE_KEYS.STATS] || {};
}

async function getSessionState() {
  const data = await storageGet([STORAGE_KEYS.SESSION_STATE]);
  return data[STORAGE_KEYS.SESSION_STATE] || { snoozeUntilMs: 0 };
}

async function broadcastToXTabs(message) {
  if (!extApi.tabs?.query) return;
  try {
    const tabs = await new Promise((resolve) => {
      const p = extApi.tabs.query(
        {
          url: [
            'https://x.com/*',
            'https://twitter.com/*',
            'https://www.zhihu.com/*',
            'https://zhihu.com/*'
          ]
        },
        resolve
      );
      if (p && typeof p.then === 'function') p.then(resolve, () => resolve([]));
    });
    for (const tab of tabs || []) {
      if (!tab.id) continue;
      try {
        const res = extApi.tabs.sendMessage(tab.id, message, () => {
          void extApi.runtime?.lastError;
        });
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Ignore inactive tabs
      }
    }
  } catch {
    // Ignore tab query failure
  }
}

async function refreshRssFeeds(force = false) {
  const settings = await getSettings();
  const data = await storageGet([STORAGE_KEYS.RSS_CACHE]);
  const cached = data[STORAGE_KEYS.RSS_CACHE] || { updatedAt: 0, items: [] };

  const intervalMs = Math.max(15, settings.serendipity.refreshIntervalMinutes || 120) * 60 * 1000;
  if (!force && cached.items?.length > 0 && Date.now() - cached.updatedAt < intervalMs) {
    return cached;
  }

  const enabledFeeds = (settings.serendipity.rssFeeds || []).filter((f) => f.enabled !== false && f.url);
  if (enabledFeeds.length === 0) {
    const empty = { updatedAt: Date.now(), items: [], errors: [] };
    await storageSet({ [STORAGE_KEYS.RSS_CACHE]: empty });
    return empty;
  }

  const results = await Promise.allSettled(
    enabledFeeds.map(async (feed) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        const res = await fetch(feed.url, {
          signal: controller.signal,
          headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        return parseFeedXml(text, feed);
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const items = [];
  const errors = [];
  results.forEach((r, idx) => {
    if (r.status === 'fulfilled') {
      items.push(...r.value);
    } else {
      errors.push({ feed: enabledFeeds[idx].name, message: String(r.reason?.message || r.reason) });
    }
  });

  const nextCache = {
    updatedAt: Date.now(),
    items: items.length > 0 ? items : (cached.items || []),
    errors
  };
  await storageSet({ [STORAGE_KEYS.RSS_CACHE]: nextCache });
  return nextCache;
}

async function handleRecordTelemetry(payload = {}) {
  return enqueueStorage(async () => {
    const today = getTodayKey();
    const allStats = await getAllStats();
    const day = allStats[today] || createEmptyDayStats(today);

    if (payload.activeSeconds > 0) day.activeSeconds += payload.activeSeconds;
    if (payload.tweetsViewed > 0) day.tweetsViewed += payload.tweetsViewed;
    if (payload.tweetsFolded > 0) day.tweetsFolded += payload.tweetsFolded;
    if (payload.forYouBlocked > 0) day.forYouBlocked += payload.forYouBlocked;
    if (payload.promotedHidden > 0) day.promotedHidden += payload.promotedHidden;

    if (payload.categories && typeof payload.categories === 'object') {
      for (const [cat, delta] of Object.entries(payload.categories)) {
        day.categories[cat] = (day.categories[cat] || 0) + delta;
      }
    }
    if (payload.topics && typeof payload.topics === 'object') {
      for (const [topic, delta] of Object.entries(payload.topics)) {
        day.topTopics[topic] = (day.topTopics[topic] || 0) + delta;
      }
    }

    allStats[today] = day;
    const pruned = pruneOldStats(allStats, 14);
    await storageSet({ [STORAGE_KEYS.STATS]: pruned });
    return day;
  });
}

async function handleMessage(msg) {
  if (!msg || !msg.type) return { ok: false, error: 'Missing message type' };

  switch (msg.type) {
    case 'GET_STATE': {
      const [settings, allStats, sessionState, cacheData] = await Promise.all([
        getSettings(),
        getAllStats(),
        getSessionState(),
        storageGet([STORAGE_KEYS.RSS_CACHE, STORAGE_KEYS.BOOK_CACHE])
      ]);
      const today = getTodayKey();
      const dayStats = allStats[today] || createEmptyDayStats(today);
      return {
        ok: true,
        settings,
        dayStats,
        allStats,
        sessionState,
        rssCache: cacheData[STORAGE_KEYS.RSS_CACHE] || { updatedAt: 0, items: [] },
        bookCache: cacheData[STORAGE_KEYS.BOOK_CACHE] || null
      };
    }

    case 'UPDATE_SETTINGS': {
      const next = mergeSettings(msg.settings);
      await storageSet({ [STORAGE_KEYS.SETTINGS]: next });
      await broadcastToXTabs({ type: 'SETTINGS_UPDATED', settings: next });
      return { ok: true, settings: next };
    }

    case 'ADD_MUTED_KEYWORD': {
      const kw = (msg.keyword || '').trim();
      if (!kw) return { ok: false, error: 'Empty keyword' };
      const settings = await getSettings();
      const exists = settings.dedup.mutedKeywords.some((k) => k.toLowerCase() === kw.toLowerCase());
      if (!exists) {
        settings.dedup.mutedKeywords.push(kw);
        await storageSet({ [STORAGE_KEYS.SETTINGS]: settings });
        await broadcastToXTabs({ type: 'SETTINGS_UPDATED', settings });
      }
      return { ok: true, settings };
    }

    case 'RECORD_TELEMETRY': {
      const dayStats = await handleRecordTelemetry(msg.payload);
      const sessionState = await getSessionState();
      return { ok: true, dayStats, sessionState };
    }

    case 'SNOOZE_QUOTA': {
      return enqueueStorage(async () => {
        const settings = await getSettings();
        const minutes = msg.minutes || settings.quota.snoozeMinutes || 5;
        const snoozeUntilMs = Date.now() + minutes * 60 * 1000;
        const sessionState = { snoozeUntilMs };
        await storageSet({ [STORAGE_KEYS.SESSION_STATE]: sessionState });

        const today = getTodayKey();
        const allStats = await getAllStats();
        const day = allStats[today] || createEmptyDayStats(today);
        day.snoozeCount = (day.snoozeCount || 0) + 1;
        allStats[today] = day;
        await storageSet({ [STORAGE_KEYS.STATS]: allStats });

        await broadcastToXTabs({ type: 'SESSION_UPDATED', sessionState, dayStats: day });
        return { ok: true, sessionState, dayStats: day };
      });
    }

    case 'RESET_TODAY_QUOTA': {
      return enqueueStorage(async () => {
        const today = getTodayKey();
        const allStats = await getAllStats();
        const day = allStats[today] || createEmptyDayStats(today);
        day.activeSeconds = 0;
        day.tweetsViewed = 0;
        allStats[today] = day;
        const sessionState = { snoozeUntilMs: 0 };
        await storageSet({
          [STORAGE_KEYS.STATS]: allStats,
          [STORAGE_KEYS.SESSION_STATE]: sessionState
        });
        await broadcastToXTabs({ type: 'SESSION_UPDATED', sessionState, dayStats: day, resetSessionTweets: true });
        return { ok: true, dayStats: day, sessionState };
      });
    }

    case 'GET_RSS_ITEMS': {
      const cache = await refreshRssFeeds(Boolean(msg.force));
      return { ok: true, rssCache: cache };
    }

    case 'GET_BOOK_RECOMMENDATIONS': {
      const [settings, allStats, cacheData] = await Promise.all([
        getSettings(),
        getAllStats(),
        storageGet([STORAGE_KEYS.BOOK_CACHE])
      ]);
      const today = getTodayKey();
      const profile = buildReadingProfile(allStats, allStats[today]);
      const cached = cacheData[STORAGE_KEYS.BOOK_CACHE] || null;
      const force = Boolean(msg.force);
      const excludeTitles = Array.isArray(msg.excludeTitles) ? msg.excludeTitles : [];
      const cacheKey = `${today}:${profile.dominant.id}`;
      const aiEnabled = Boolean(settings.ai.enabled && settings.ai.enableBookRecommendations !== false);

      // Return fresh cache if same day & category & mode and not forced
      if (
        !force &&
        cached &&
        cached.cacheKey === cacheKey &&
        cached.source === (aiEnabled ? 'ai' : 'local') &&
        Array.isArray(cached.books) &&
        cached.books.length > 0
      ) {
        return { ok: true, bookCache: cached };
      }

      if (aiEnabled) {
        try {
          const aiRes = await recommendBooksWithAi(settings.ai, profile, excludeTitles);
          if (aiRes.books.length > 0) {
            const nextCache = {
              cacheKey,
              source: 'ai',
              updatedAt: Date.now(),
              dominantId: profile.dominant.id,
              dominantLabel: profile.dominant.label,
              dominantPercent: profile.dominant.percent,
              summary: aiRes.summary,
              books: aiRes.books
            };
            await storageSet({ [STORAGE_KEYS.BOOK_CACHE]: nextCache });
            return { ok: true, bookCache: nextCache };
          }
        } catch (err) {
          // Graceful fallback to local curated books if AI call fails
          const fallbackSeed = Number(msg.seed) || 0;
          const localBooks = selectLocalBooks(profile, 3, fallbackSeed);
          return {
            ok: true,
            bookCache: {
              cacheKey,
              source: 'local_fallback',
              error: err?.message || String(err),
              updatedAt: Date.now(),
              dominantId: profile.dominant.id,
              dominantLabel: profile.dominant.label,
              dominantPercent: profile.dominant.percent,
              summary: '',
              books: localBooks
            }
          };
        }
      }

      const seed = Number(msg.seed) || 0;
      const localCache = {
        cacheKey,
        source: 'local',
        updatedAt: Date.now(),
        dominantId: profile.dominant.id,
        dominantLabel: profile.dominant.label,
        dominantPercent: profile.dominant.percent,
        summary: '',
        books: selectLocalBooks(profile, 2, seed)
      };
      await storageSet({ [STORAGE_KEYS.BOOK_CACHE]: localCache });
      return { ok: true, bookCache: localCache };
    }

    case 'AI_ANALYZE_BATCH': {
      const settings = await getSettings();
      if (!settings.ai.enabled) return { ok: false, error: 'AI disabled' };
      const result = await analyzeTweetBatch(settings.ai, msg.tweets || []);
      return { ok: true, result };
    }

    case 'AI_SUMMARIZE_FOLDED': {
      const settings = await getSettings();
      if (!settings.ai.enabled) return { ok: false, error: 'AI disabled' };
      const result = await summarizeFoldedTweets(settings.ai, msg.tweets || []);
      return { ok: true, result };
    }

    case 'AI_TEST_CONNECTION': {
      const aiConfig = { ...(msg.aiConfig || {}), enabled: true };
      const res = await callLlmJson(
        aiConfig,
        'Return only valid JSON: {"status":"ok","message":"connected"}',
        'ping'
      );
      return { ok: true, result: res };
    }

    default:
      return { ok: false, error: `Unknown message type: ${msg.type}` };
  }
}

extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
  return true; // keep async message channel open
});

extApi.runtime.onInstalled?.addListener(async () => {
  const existing = await storageGet([STORAGE_KEYS.SETTINGS]);
  if (!existing[STORAGE_KEYS.SETTINGS]) {
    await storageSet({ [STORAGE_KEYS.SETTINGS]: mergeSettings({}) });
  }
  if (extApi.alarms?.create) {
    extApi.alarms.create(RSS_ALARM_NAME, { periodInMinutes: 120 });
  }
  refreshRssFeeds(false).catch(() => {});
});

extApi.alarms?.onAlarm?.addListener((alarm) => {
  if (alarm.name === RSS_ALARM_NAME) {
    refreshRssFeeds(true).catch(() => {});
  }
});
