import { extApi, sendMessage } from '../shared/browser-api.js';
import { DEFAULT_SETTINGS, mergeSettings } from '../shared/defaults.js';
import { DeduplicationEngine } from '../core/dedup.js';
import { classifyTweetCategory, computeDiversityScore, createEmptyDayStats, getTodayKey } from '../core/diet.js';
import { evaluateQuotaState } from '../core/quota.js';
import { selectDiverseItems } from '../core/rss.js';
import { buildReadingProfile, selectLocalBooks, buildBookSearchUrl } from '../core/books.js';

const CURRENT_SITE = /(^|\.)zhihu\.com$/i.test(location.hostname) ? 'zhihu' : 'x';
const IS_ZHIHU = CURRENT_SITE === 'zhihu';
const SITE_DISPLAY_NAME = IS_ZHIHU ? '知乎' : 'X';

const FOR_YOU_LABELS = ['for you', '为你推荐', '為你推薦', 'おすすめ', 'para ti', 'pour vous'];
const FOLLOWING_LABELS = ['following', '正在关注', '跟隨中', 'フォロー中', 'siguiendo', 'abonnements'];
const PROMOTED_MARKERS = ['ad', 'promoted', '广告', '推广', 'プロモーション', 'publicidad'];

const state = {
  settings: mergeSettings(DEFAULT_SETTINGS),
  dayStats: createEmptyDayStats(),
  allStats: {},
  sessionState: { snoozeUntilMs: 0 },
  rssItems: [],
  rssSeed: 0,
  bookCache: null,
  bookSeed: 0,
  bookLoading: false,
  bookExcludedTitles: [],
  bookAutoRequestedKey: '',
  sessionTweets: 0,
  lastActivityAt: Date.now(),
  lastPath: location.pathname,
  redirectedListForPath: false,
  aiInsight: null,
  aiSummaryHtml: '',
  aiBuffer: [],
  aiSentIds: new Set(),
  aiInFlight: false,
  sidebarCollapsed: false,
  lastSidebarRenderKey: '',
  foldedTweetStore: new Map(), // tweetId -> { text, author, element }
  viewedTweetIds: new Set(),
  processedTweetIds: new Set(),
  pendingTelemetry: {
    activeSeconds: 0,
    tweetsViewed: 0,
    tweetsFolded: 0,
    forYouBlocked: 0,
    promotedHidden: 0,
    categories: {},
    topics: {}
  }
};

const dedupEngine = new DeduplicationEngine(250);
let lockOverlayEl = null;
let capsuleEl = null;
let sidebarCardEl = null;
let observedSidebarEl = null;
let sidebarResizeObserver = null;
let positionRafScheduled = false;
let snoozeTimerId = null;

function showToast(text, duration = 2600) {
  const el = document.createElement('div');
  el.className = 'unbubble-toast';
  el.textContent = text;
  document.documentElement.appendChild(el);
  setTimeout(() => el.remove(), duration);
}

function applyRootClasses() {
  const root = document.documentElement;
  const s = state.settings;
  root.classList.toggle('unbubble-site-zhihu', IS_ZHIHU);
  root.classList.toggle('unbubble-site-x', !IS_ZHIHU);
  root.classList.toggle('unbubble-enabled', Boolean(s.enabled));
  root.classList.toggle('unbubble-hide-trending', Boolean(s.feedCleaner.hideTrending));
  root.classList.toggle('unbubble-hide-who', Boolean(s.feedCleaner.hideWhoToFollow));
  root.classList.toggle('unbubble-hide-explore', Boolean(s.feedCleaner.hideExploreNav));
  root.classList.toggle('unbubble-hide-metrics', Boolean(s.feedCleaner.hideEngagementMetrics));
  root.classList.toggle('unbubble-hide-premium', Boolean(s.feedCleaner.hidePremiumUpsell));
  root.classList.toggle('unbubble-block-foryou', Boolean(s.feedCleaner.blockForYou));
}

function queueTelemetry(delta = {}) {
  const p = state.pendingTelemetry;
  if (delta.activeSeconds) {
    p.activeSeconds += delta.activeSeconds;
    state.dayStats.activeSeconds = (state.dayStats.activeSeconds || 0) + delta.activeSeconds;
  }
  if (delta.tweetsViewed) {
    p.tweetsViewed += delta.tweetsViewed;
    state.dayStats.tweetsViewed = (state.dayStats.tweetsViewed || 0) + delta.tweetsViewed;
    state.sessionTweets += delta.tweetsViewed;
  }
  if (delta.tweetsFolded) {
    p.tweetsFolded += delta.tweetsFolded;
    state.dayStats.tweetsFolded = (state.dayStats.tweetsFolded || 0) + delta.tweetsFolded;
  }
  if (delta.forYouBlocked) {
    p.forYouBlocked += delta.forYouBlocked;
    state.dayStats.forYouBlocked = (state.dayStats.forYouBlocked || 0) + delta.forYouBlocked;
  }
  if (delta.promotedHidden) {
    p.promotedHidden += delta.promotedHidden;
    state.dayStats.promotedHidden = (state.dayStats.promotedHidden || 0) + delta.promotedHidden;
  }
  if (delta.category) {
    p.categories[delta.category] = (p.categories[delta.category] || 0) + 1;
    state.dayStats.categories = state.dayStats.categories || {};
    state.dayStats.categories[delta.category] = (state.dayStats.categories[delta.category] || 0) + 1;
  }
  if (Array.isArray(delta.topics)) {
    state.dayStats.topTopics = state.dayStats.topTopics || {};
    for (const t of delta.topics) {
      p.topics[t] = (p.topics[t] || 0) + 1;
      state.dayStats.topTopics[t] = (state.dayStats.topTopics[t] || 0) + 1;
    }
  }
}

async function flushTelemetry() {
  const p = state.pendingTelemetry;
  const hasData = p.activeSeconds || p.tweetsViewed || p.tweetsFolded || p.forYouBlocked
    || p.promotedHidden || Object.keys(p.categories).length || Object.keys(p.topics).length;
  if (!hasData) return;

  const snapshot = {
    activeSeconds: p.activeSeconds,
    tweetsViewed: p.tweetsViewed,
    tweetsFolded: p.tweetsFolded,
    forYouBlocked: p.forYouBlocked,
    promotedHidden: p.promotedHidden,
    categories: { ...p.categories },
    topics: { ...p.topics }
  };

  state.pendingTelemetry = {
    activeSeconds: 0,
    tweetsViewed: 0,
    tweetsFolded: 0,
    forYouBlocked: 0,
    promotedHidden: 0,
    categories: {},
    topics: {}
  };

  try {
    const res = await sendMessage({ type: 'RECORD_TELEMETRY', payload: snapshot });
    if (res?.ok && res.dayStats) {
      state.dayStats = res.dayStats;
      if (res.sessionState) state.sessionState = res.sessionState;
    }
  } catch {
    // Background worker might be waking up; ignore transient error
  }
}

// ---------- 1. Feed Cleaner & For You / Zhihu Recommend Blocker ----------

function enforceZhihuNoRecommend() {
  const tabs = document.querySelectorAll('.TopstoryTabs a, nav.TopstoryTabs a, [role="tablist"] a');
  let followTab = null;

  for (const tab of tabs) {
    const href = (tab.getAttribute('href') || '').trim();
    const txt = (tab.textContent || '').trim();
    if (href === '/' || href === '/recommend' || href === '/hot' || txt === '推荐' || txt === '热榜') {
      tab.setAttribute('data-unbubble-foryou', '1');
    } else if (href === '/follow' || txt === '关注') {
      followTab = tab;
    }
  }

  // Only auto-switch on home recommend / hot list routes when user appears logged in
  const path = location.pathname;
  const onRecommendOrHot = path === '/' || path === '/hot' || path === '/recommend';
  const isLoggedOut = Boolean(document.querySelector('.SignFlow, button.AppHeader-login'));

  if (onRecommendOrHot && !isLoggedOut && !state.redirectedListForPath && followTab) {
    state.redirectedListForPath = true;
    queueTelemetry({ forYouBlocked: 1 });
    showToast('🫧 已自动切离知乎「推荐 / 热榜」，进入「关注」流');
    followTab.click();
  }
}

function enforceNoForYou() {
  if (!state.settings.enabled || !state.settings.feedCleaner.blockForYou) return;
  if (IS_ZHIHU) {
    enforceZhihuNoRecommend();
    return;
  }

  const path = location.pathname;
  if (path !== '/home' && path !== '/') return;

  // Optional redirect to user's curated List
  if (
    state.settings.feedCleaner.defaultLandingMode === 'list' &&
    state.settings.feedCleaner.defaultListUrl &&
    !state.redirectedListForPath &&
    /^https:\/\/(x|twitter)\.com\/i\/lists\/\d+/i.test(state.settings.feedCleaner.defaultListUrl)
  ) {
    state.redirectedListForPath = true;
    location.replace(state.settings.feedCleaner.defaultListUrl);
    return;
  }

  const tablists = document.querySelectorAll('div[role="tablist"]');
  for (const list of tablists) {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    if (tabs.length < 2) continue;

    let forYouTab = null;
    let followingTab = null;

    for (const tab of tabs) {
      const txt = (tab.textContent || '').trim().toLowerCase();
      if (FOR_YOU_LABELS.some((l) => txt === l || txt.includes(l))) {
        forYouTab = tab;
      } else if (FOLLOWING_LABELS.some((l) => txt === l || txt.includes(l))) {
        followingTab = tab;
      }
    }

    if (forYouTab && followingTab) {
      const wasSelected = forYouTab.getAttribute('aria-selected') === 'true';
      forYouTab.setAttribute('data-unbubble-foryou', '1');
      if (wasSelected) {
        followingTab.click();
        queueTelemetry({ forYouBlocked: 1 });
        showToast('🫧 已自动切离「For You 推荐」，进入「Following 关注流」');
      }
    }
  }
}

function tagZhihuSidebarDistractions() {
  const sidebar = document.querySelector('.GlobalSideBar, .Question-sideColumn');
  if (!sidebar) return;

  const cards = sidebar.querySelectorAll('.Card, .Pc-card, .Banner-link, .AdblockBanner, .RelatedCommodities');
  for (const card of cards) {
    if (card.getAttribute('data-unbubble-hide')) continue;
    const text = (card.textContent || '').slice(0, 160);
    if (
      card.matches('.Pc-card, .Banner-link, .AdblockBanner, .RelatedCommodities') ||
      text.includes('广告') ||
      text.includes('盐选') ||
      text.includes('会员')
    ) {
      card.setAttribute('data-unbubble-hide', 'premium');
    } else if (text.includes('推荐关注') || text.includes('你可能感兴趣') || text.includes('相关推荐') || text.includes('相关问题')) {
      card.setAttribute('data-unbubble-hide', 'who-to-follow');
    } else if (text.includes('热榜') || text.includes('热门') || text.includes('创作中心')) {
      card.setAttribute('data-unbubble-hide', 'trending');
    }
  }
}

function tagSidebarDistractions() {
  if (!state.settings.enabled) return;
  if (IS_ZHIHU) {
    tagZhihuSidebarDistractions();
    return;
  }

  const sidebar = document.querySelector('[data-testid="sidebarColumn"]');
  if (!sidebar) return;

  const sections = sidebar.querySelectorAll('section, aside, div[data-testid="sidebarColumn"] > div > div > div > div > div > div');
  for (const el of sections) {
    if (el.classList.contains('unbubble-sidebar-card')) continue;
    if (el.getAttribute('data-unbubble-hide')) continue;

    const aria = (el.getAttribute('aria-label') || '').toLowerCase();
    const text = (el.textContent || '').slice(0, 120).toLowerCase();

    if (
      aria.includes('trending') ||
      aria.includes('当前趋势') ||
      el.querySelector('[data-testid="trend"]')
    ) {
      const container = el.closest('section')?.parentElement || el;
      if (!container.classList.contains('unbubble-sidebar-card') && !container.querySelector('input[data-testid="SearchBox_Search_Input"]')) {
        container.setAttribute('data-unbubble-hide', 'trending');
      }
    } else if (
      aria.includes('who to follow') ||
      aria.includes('推荐关注') ||
      aria.includes('relevant people') ||
      (el.tagName === 'ASIDE' && (text.includes('who to follow') || text.includes('推荐关注') || text.includes('你可能喜欢')))
    ) {
      el.setAttribute('data-unbubble-hide', 'who-to-follow');
    } else if (
      el.tagName === 'ASIDE' &&
      (el.querySelector('a[href*="/i/premium_sign_up"]') || text.includes('subscribe to premium') || text.includes('订阅 premium'))
    ) {
      el.setAttribute('data-unbubble-hide', 'premium');
    }
  }
}

// ---------- 2. Tweet Extraction, Deduplication & Folding ----------

function hashFallback(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `h_${(h >>> 0).toString(36)}`;
}

function isPromotedTweet(article) {
  if (article.querySelector('[data-testid="placementTracking"]')) return true;
  const spans = article.querySelectorAll('span');
  for (const sp of spans) {
    if (sp.children.length > 0) continue;
    const t = (sp.textContent || '').trim().toLowerCase();
    if (PROMOTED_MARKERS.includes(t)) {
      // Ensure it is not inside main tweet text
      if (!sp.closest('[data-testid="tweetText"]')) return true;
    }
  }
  return false;
}

function extractTweetData(article) {
  const statusLinks = [...article.querySelectorAll('a[href*="/status/"]')];
  let id = '';
  let author = '';
  let quotedStatusId = '';

  for (const a of statusLinks) {
    const m = (a.getAttribute('href') || '').match(/^\/([^/]+)\/status\/(\d+)/);
    if (m) {
      if (!id) {
        author = m[1];
        id = m[2];
      } else if (m[2] !== id && !quotedStatusId) {
        quotedStatusId = m[2];
      }
    }
  }

  const textNodes = [...article.querySelectorAll('[data-testid="tweetText"]')];
  const text = textNodes[0]?.innerText?.trim() || '';
  const quotedText = textNodes[1]?.innerText?.trim() || '';

  if (!id) {
    id = hashFallback(`${author}|${text.slice(0, 120)}`);
  }

  const links = [];
  for (const a of article.querySelectorAll('a[href^="http"]')) {
    const titleOrText = a.getAttribute('title') || a.textContent || '';
    const href = a.href || '';
    // Prefer expanded URL when X displays full URL in text/title
    if (/^https?:\/\//i.test(titleOrText.trim())) {
      links.push(titleOrText.trim());
    } else if (href && !href.includes('t.co/')) {
      links.push(href);
    } else if (href) {
      links.push(href);
    }
  }

  return { id, author, text, quotedText, quotedStatusId, links };
}

function unwrapZhihuLink(href) {
  if (!href) return '';
  try {
    const u = new URL(href);
    if (u.hostname === 'link.zhihu.com' && u.searchParams.get('target')) {
      return u.searchParams.get('target');
    }
    return href;
  } catch {
    return href;
  }
}

function isPromotedZhihuItem(itemEl) {
  if (itemEl.classList.contains('TopstoryItem--advertCard')) return true;
  if (itemEl.querySelector('.Pc-feedAd-container, .AdvertImg, .TopstoryItem-advertCard')) return true;
  const spans = itemEl.querySelectorAll('span, div.Popover');
  for (const sp of spans) {
    if (sp.children.length > 0) continue;
    const t = (sp.textContent || '').trim();
    if (t === '广告' || t === '推广') {
      if (!sp.closest('.RichContent-inner, .RichText')) return true;
    }
  }
  return false;
}

function extractZhihuItemData(itemEl) {
  const contentItem = itemEl.querySelector('.ContentItem[data-zop]') || itemEl.closest?.('.ContentItem[data-zop]');
  let zop = null;
  if (contentItem) {
    try {
      zop = JSON.parse(contentItem.getAttribute('data-zop') || '{}');
    } catch {
      zop = null;
    }
  }

  let id = zop?.itemId ? `zhihu_${zop.type || 'item'}_${zop.itemId}` : '';
  const author = (zop?.authorName || itemEl.querySelector('.AuthorInfo-name, meta[itemprop="name"]')?.textContent || '').trim();
  const title = (zop?.title || itemEl.querySelector('h2.ContentItem-title, .ContentItem-title a')?.textContent || '').trim();
  const body = (itemEl.querySelector('.RichContent-inner, .RichText, .CopyrightRichText-richText')?.innerText || '').trim().slice(0, 600);
  const text = [title, body].filter(Boolean).join(' ').trim();

  let questionId = '';
  for (const a of itemEl.querySelectorAll('a[href*="/question/"], a[href*="/answer/"], a[href*="/p/"]')) {
    const href = a.getAttribute('href') || '';
    if (!questionId) {
      const qm = href.match(/\/question\/(\d+)/);
      if (qm) questionId = qm[1];
    }
    if (!id) {
      const am = href.match(/\/(answer|p|zvideo)\/(\d+)/);
      if (am) id = `zhihu_${am[1]}_${am[2]}`;
    }
  }

  if (!id) {
    id = `zhihu_${hashFallback(`${author}|${title}|${body.slice(0, 100)}`)}`;
  }

  const links = [];
  for (const a of itemEl.querySelectorAll('a[href^="http"]')) {
    const unwrapped = unwrapZhihuLink(a.href);
    if (unwrapped) links.push(unwrapped);
  }

  const onQuestionPage = /^\/question\/\d+/.test(location.pathname);
  return {
    id,
    author,
    text,
    quotedText: '',
    quotedStatusId: '',
    groupId: !onQuestionPage && questionId ? `zhihu_q_${questionId}` : '',
    groupLabel: '同一个知乎问题',
    groupTopic: title.slice(0, 12),
    links
  };
}

function isPromotedItem(itemEl) {
  return IS_ZHIHU ? isPromotedZhihuItem(itemEl) : isPromotedTweet(itemEl);
}

function extractFeedItemData(itemEl) {
  return IS_ZHIHU ? extractZhihuItemData(itemEl) : extractTweetData(itemEl);
}

function getFeedItemElements() {
  if (IS_ZHIHU) {
    return document.querySelectorAll('.TopstoryItem, .QuestionAnswers-answers .List-item, .TopicFeedList .List-item');
  }
  return document.querySelectorAll('article[data-testid="tweet"]');
}

function cleanupOrphanFoldPills() {
  const pills = document.querySelectorAll('.unbubble-fold-pill');
  for (const pill of pills) {
    const next = pill.nextElementSibling;
    const expectedId = pill.getAttribute('data-unbubble-for');
    if (
      !next ||
      !next.hasAttribute('data-unbubble-id') ||
      next.getAttribute('data-unbubble-id') !== expectedId
    ) {
      pill.remove();
    }
  }
}

function applyFoldUI(article, tweet, decision) {
  const parent = article.parentElement;
  if (!parent) return;

  const existingPill = article.previousElementSibling;
  if (
    existingPill &&
    existingPill.classList.contains('unbubble-fold-pill') &&
    existingPill.getAttribute('data-unbubble-for') === tweet.id
  ) {
    return;
  }

  article.setAttribute('data-unbubble-folded', '1');
  state.foldedTweetStore.set(tweet.id, { ...tweet, reason: decision.label });

  const pill = document.createElement('div');
  pill.className = 'unbubble-fold-pill';
  pill.setAttribute('data-unbubble-for', tweet.id);
  pill.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  const info = document.createElement('div');
  info.className = 'unbubble-fold-info';

  const badge = document.createElement('span');
  badge.className = 'unbubble-fold-badge';
  badge.textContent = '🫧';

  const reasonSpan = document.createElement('span');
  reasonSpan.className = 'unbubble-fold-reason';
  reasonSpan.textContent = `已折叠 · ${decision.label || '重复或同质内容'}`;
  reasonSpan.title = `${decision.label || ''}\n${tweet.text.slice(0, 160)}`;

  info.append(badge, reasonSpan);

  const actions = document.createElement('div');
  actions.className = 'unbubble-fold-actions';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'unbubble-btn-mini';
  toggleBtn.textContent = '展开';
  toggleBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const isFolded = article.getAttribute('data-unbubble-folded') === '1';
    if (isFolded) {
      article.removeAttribute('data-unbubble-folded');
      pill.classList.add('expanded');
      reasonSpan.textContent = `已展开 · ${decision.label || '重复或同质内容'}`;
      toggleBtn.textContent = '收起';
    } else {
      article.setAttribute('data-unbubble-folded', '1');
      pill.classList.remove('expanded');
      reasonSpan.textContent = `已折叠 · ${decision.label || '重复或同质内容'}`;
      toggleBtn.textContent = '展开';
    }
    // Prompt X's virtualized timeline to recalculate cell heights cleanly
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
  });
  actions.appendChild(toggleBtn);

  if (decision.topic && !decision.topic.startsWith('@') && decision.reason !== 'muted_keyword') {
    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'unbubble-btn-mini muted';
    muteBtn.textContent = `屏蔽「${decision.topic.slice(0, 10)}」`;
    muteBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const res = await sendMessage({ type: 'ADD_MUTED_KEYWORD', keyword: decision.topic });
      if (res?.ok && res.settings) {
        state.settings = res.settings;
        showToast(`已将「${decision.topic}」加入屏蔽词`);
        muteBtn.remove();
      }
    });
    actions.appendChild(muteBtn);
  }

  pill.append(info, actions);
  // Insert BEFORE <article> so we never interfere with <article>'s horizontal flex layout
  parent.insertBefore(pill, article);
}

// Viewport observer to count actually read tweets accurately
const viewObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      const tweetId = el.getAttribute('data-unbubble-id');
      if (!tweetId || state.viewedTweetIds.has(tweetId)) continue;
      if (el.getAttribute('data-unbubble-folded') === '1') continue;

      state.viewedTweetIds.add(tweetId);
      const category = el.getAttribute('data-unbubble-cat') || 'other';
      const topics = (el.getAttribute('data-unbubble-topics') || '').split(',').filter(Boolean);
      queueTelemetry({ tweetsViewed: 1, category, topics });
      updateQuotaAndVisuals();
      renderSidebarPanel();
      viewObserver.unobserve(el);
    }
  },
  { threshold: 0.45 }
);

function inspectArticle(article) {
  if (!state.settings.enabled) return;
  if (article.getAttribute('data-unbubble-checked') === '1') return;
  article.setAttribute('data-unbubble-checked', '1');

  if (state.settings.feedCleaner.hidePromoted && isPromotedItem(article)) {
    article.setAttribute('data-unbubble-promoted', '1');
    queueTelemetry({ promotedHidden: 1 });
    return;
  }

  const tweet = extractFeedItemData(article);
  if (!tweet.text && !tweet.quotedText) return;
  article.setAttribute('data-unbubble-id', tweet.id);

  // Don't fold the focal tweet when explicitly opening an X status detail link
  const onStatusPage = !IS_ZHIHU && /\/status\/\d+/.test(location.pathname);
  const isFocalDetailTweet = onStatusPage && location.pathname.includes(`/status/${tweet.id}`);
  if (!isFocalDetailTweet && state.settings.dedup.enabled) {
    const decision = dedupEngine.evaluate(tweet, state.settings.dedup);
    if (decision.fold) {
      applyFoldUI(article, tweet, decision);
      queueTelemetry({ tweetsFolded: 1 });
      renderSidebarPanel();
      return;
    }
    if (decision.topics?.length) {
      article.setAttribute('data-unbubble-topics', decision.topics.join(','));
    }
  }

  const category = classifyTweetCategory(`${tweet.text} ${tweet.quotedText}`);
  article.setAttribute('data-unbubble-cat', category);
  viewObserver.observe(article);

  // Queue for optional AI batch semantic check
  if (state.settings.ai.enabled && tweet.text.length >= 20 && !state.aiSentIds.has(tweet.id)) {
    state.aiSentIds.add(tweet.id);
    state.aiBuffer.push({ id: tweet.id, author: tweet.author, text: tweet.text });
    maybeRunAiBatch();
  }
}

async function maybeRunAiBatch() {
  const batchSize = Math.max(4, state.settings.ai.batchSize || 8);
  if (state.aiInFlight || state.aiBuffer.length < batchSize) return;

  state.aiInFlight = true;
  const batch = state.aiBuffer.splice(0, batchSize);
  try {
    const res = await sendMessage({ type: 'AI_ANALYZE_BATCH', tweets: batch });
    if (res?.ok && res.result) {
      const { duplicates, echoAlert, counterPerspective } = res.result;
      if (echoAlert || counterPerspective) {
        state.aiInsight = { echoAlert, counterPerspective, updatedAt: Date.now() };
      }
      for (const dup of duplicates || []) {
        const target = document.querySelector(`[data-unbubble-id="${CSS.escape(dup.id)}"]`);
        if (target && target.getAttribute('data-unbubble-folded') !== '1') {
          const tData = batch.find((b) => b.id === dup.id) || { id: dup.id, text: '', author: '' };
          applyFoldUI(target, tData, {
            fold: true,
            reason: 'ai_duplicate',
            topic: dup.topic || '',
            label: `AI 识别为同质观点${dup.topic ? `「${dup.topic}」` : ''}${dup.reason ? `：${dup.reason}` : ''}`
          });
          queueTelemetry({ tweetsFolded: 1 });
        }
      }
      renderSidebarPanel();
    }
  } catch {
    // Silent fallback to local mode on AI error
  } finally {
    state.aiInFlight = false;
  }
}

function scanPage() {
  if (!state.settings.enabled) return;
  enforceNoForYou();
  tagSidebarDistractions();
  cleanupOrphanFoldPills();
  const items = getFeedItemElements();
  for (const item of items) {
    inspectArticle(item);
  }
  ensureSidebarPanel();
}

// ---------- 3. Sidebar Serendipity & Diet Panel ----------

function getSidebarElement() {
  if (IS_ZHIHU) {
    return document.querySelector('.GlobalSideBar, .Question-sideColumn');
  }
  return document.querySelector('[data-testid="sidebarColumn"]');
}

function syncThemeMode() {
  if (!document.body) return;
  const bg = getComputedStyle(document.body).backgroundColor || '';
  const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) {
    const brightness = Number(m[1]) + Number(m[2]) + Number(m[3]);
    document.documentElement.classList.toggle('unbubble-light', brightness > 450);
  } else if (IS_ZHIHU) {
    document.documentElement.classList.add('unbubble-light');
  }
}

function shouldYieldSidebarPanel() {
  const active = document.activeElement;
  if (IS_ZHIHU) {
    if (active && active.closest?.('.SearchBar, header.AppHeader')) return true;
    if (document.querySelector('.SearchBar-menu, .Modal-wrapper, .ImageView-img, [role="dialog"]')) return true;
    return false;
  }
  // Yield when X search input is focused or typeahead dropdown is open
  if (active && active.closest?.('form[role="search"]')) return true;
  if (document.querySelector('[data-testid^="typeaheadDropdown"]')) return true;
  // Yield when any X modal / image lightbox / compose dialog is open
  if (document.querySelector('[aria-modal="true"], [data-testid="mask"]')) return true;
  return false;
}

function positionSidebarPanel() {
  if (!sidebarCardEl || !document.contains(sidebarCardEl)) return;

  const sidebar = getSidebarElement();
  if (!sidebar || shouldYieldSidebarPanel()) {
    sidebarCardEl.classList.add('ub-yield');
    return;
  }

  const rect = sidebar.getBoundingClientRect();
  if (rect.width < 180 || rect.right <= 0 || rect.left >= window.innerWidth) {
    sidebarCardEl.classList.add('ub-yield');
    return;
  }

  let top = 16;
  if (IS_ZHIHU) {
    const header = document.querySelector('header.AppHeader');
    if (header) {
      const hRect = header.getBoundingClientRect();
      top = hRect.height > 0 && hRect.bottom > 0 && hRect.bottom < 120
        ? Math.max(60, Math.round(hRect.bottom + 12))
        : 64;
    } else {
      top = 64;
    }
  } else {
    // Place cleanly right below X's fixed search bar (if present on this route)
    const searchForm = sidebar.querySelector('form[role="search"]');
    if (searchForm) {
      const sRect = searchForm.getBoundingClientRect();
      if (sRect.height > 0 && sRect.bottom > 0 && sRect.bottom < 140) {
        top = Math.max(60, Math.round(sRect.bottom + 12));
      } else {
        top = 64;
      }
    }
  }

  const maxHeight = Math.max(180, window.innerHeight - top - 66);
  sidebarCardEl.style.left = `${Math.round(rect.left)}px`;
  sidebarCardEl.style.width = `${Math.round(rect.width)}px`;
  sidebarCardEl.style.top = `${top}px`;
  sidebarCardEl.style.maxHeight = `${maxHeight}px`;
  sidebarCardEl.classList.remove('ub-yield');
}

function schedulePositionSidebarPanel() {
  if (positionRafScheduled) return;
  positionRafScheduled = true;
  requestAnimationFrame(() => {
    positionRafScheduled = false;
    positionSidebarPanel();
  });
}

function ensureSidebarPanel() {
  if (!state.settings.enabled || !state.settings.serendipity.showSidebarPanel) {
    if (sidebarCardEl) {
      sidebarCardEl.remove();
      sidebarCardEl = null;
      state.lastSidebarRenderKey = '';
    }
    return;
  }

  syncThemeMode();
  const sidebar = getSidebarElement();
  if (!sidebar) {
    if (sidebarCardEl) sidebarCardEl.classList.add('ub-yield');
    return;
  }

  if (!sidebarCardEl || !document.contains(sidebarCardEl)) {
    sidebarCardEl = document.createElement('section');
    sidebarCardEl.className = 'unbubble-sidebar-card';
    if (state.sidebarCollapsed) sidebarCardEl.classList.add('ub-collapsed');
    // Mount outside #react-root so X's dynamic scroll/sticky sidebar layers can never cover it
    document.documentElement.appendChild(sidebarCardEl);
    state.lastSidebarRenderKey = '';
    renderSidebarPanel(true);
  }

  if (observedSidebarEl !== sidebar) {
    sidebarResizeObserver?.disconnect();
    observedSidebarEl = sidebar;
    if (typeof ResizeObserver !== 'undefined') {
      sidebarResizeObserver = new ResizeObserver(() => schedulePositionSidebarPanel());
      sidebarResizeObserver.observe(sidebar);
    }
  }

  positionSidebarPanel();
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCurrentReadingProfile() {
  const merged = { ...(state.allStats || {}), [getTodayKey()]: state.dayStats };
  return buildReadingProfile(merged, state.dayStats);
}

async function requestBookRecommendations(force = false) {
  if (state.bookLoading) return;
  if (!state.settings.serendipity.enableBookRecommendations) return;

  state.bookLoading = true;
  renderSidebarPanel(true);
  try {
    // Flush latest category telemetry first so background has up-to-date counts
    await flushTelemetry();
    const res = await sendMessage({
      type: 'GET_BOOK_RECOMMENDATIONS',
      force,
      seed: state.bookSeed,
      excludeTitles: state.bookExcludedTitles
    });
    if (res?.ok && res.bookCache) {
      state.bookCache = res.bookCache;
      for (const b of res.bookCache.books || []) {
        if (b.title && !state.bookExcludedTitles.includes(b.title)) {
          state.bookExcludedTitles.push(b.title);
        }
      }
      if (state.bookExcludedTitles.length > 15) {
        state.bookExcludedTitles = state.bookExcludedTitles.slice(-15);
      }
    }
  } catch {
    // Local fallback still renders smoothly
  } finally {
    state.bookLoading = false;
    renderSidebarPanel(true);
  }
}

function maybeAutoFetchAiBooks(profile) {
  if (!state.settings.serendipity.enableBookRecommendations) return;
  if (!state.settings.ai.enabled || state.settings.ai.enableBookRecommendations === false) return;
  if (!profile.isConcentrated || state.bookLoading) return;

  const key = `${getTodayKey()}:${profile.dominant.id}`;
  if (state.bookCache?.source === 'ai' && state.bookCache?.cacheKey === key) return;
  if (state.bookAutoRequestedKey === key) return;

  state.bookAutoRequestedKey = key;
  requestBookRecommendations(false);
}

function getBooksToDisplay(profile) {
  const aiReady = Boolean(state.settings.ai.enabled && state.settings.ai.enableBookRecommendations !== false);
  const key = `${getTodayKey()}:${profile.dominant.id}`;
  if (
    aiReady &&
    state.bookCache &&
    state.bookCache.source === 'ai' &&
    state.bookCache.cacheKey === key &&
    state.bookCache.books?.length
  ) {
    return {
      books: state.bookCache.books,
      source: 'ai',
      summary: state.bookCache.summary || ''
    };
  }
  return {
    books: selectLocalBooks(profile, 2, state.bookSeed),
    source: 'local',
    summary: ''
  };
}

function renderSidebarPanel(force = false) {
  if (!sidebarCardEl || !document.contains(sidebarCardEl)) return;

  const diversity = computeDiversityScore(state.dayStats.categories);
  const profile = getCurrentReadingProfile();
  maybeAutoFetchAiBooks(profile);

  const mins = Math.floor((state.dayStats.activeSeconds || 0) / 60);
  const renderKey = [
    mins,
    state.dayStats.tweetsViewed || 0,
    state.dayStats.tweetsFolded || 0,
    diversity.score,
    profile.dominant.id,
    profile.dominant.percent,
    state.rssSeed,
    state.rssItems.length,
    state.bookSeed,
    state.bookLoading ? 1 : 0,
    state.bookCache?.updatedAt || 0,
    state.foldedTweetStore.size,
    state.settings.ai.enabled ? 1 : 0,
    state.settings.serendipity.enableBookRecommendations ? 1 : 0,
    state.aiInsight?.updatedAt || 0,
    state.aiSummaryHtml.length,
    state.sidebarCollapsed ? 1 : 0,
    (state.settings.serendipity.curatedLists || []).length
  ].join('|');

  if (!force && renderKey === state.lastSidebarRenderKey) {
    return;
  }
  state.lastSidebarRenderKey = renderKey;
  const prevScrollTop = sidebarCardEl.scrollTop;

  const scoreClass = diversity.score < 45 ? 'danger' : diversity.score < 68 ? 'warn' : '';

  const barHtml = diversity.breakdown.length
    ? diversity.breakdown
        .map((c) => `<div style="width:${c.percent}%;background:${c.color}" title="${escapeHtml(c.label)} ${c.percent}%"></div>`)
        .join('')
    : '<div style="width:100%;background:rgba(148,163,184,0.25)"></div>';

  const legendHtml = diversity.breakdown.slice(0, 4)
    .map((c) => `<span><i class="unbubble-diet-dot" style="background:${c.color}"></i>${escapeHtml(c.label)} ${c.percent}%</span>`)
    .join('');

  const warningHtml = diversity.bubbleWarning && diversity.dominant
    ? `<div class="unbubble-warning-box">⚠️ 今日信息单一度偏高：<strong>${escapeHtml(diversity.dominant.label)}</strong> 占比已达 ${diversity.dominant.percent}%。建议换个领域看看，或读本深度好书沉淀一下。</div>`
    : '';

  const aiHtml = state.aiInsight && (state.aiInsight.echoAlert || state.aiInsight.counterPerspective)
    ? `<div class="unbubble-ai-box">
        <strong>✨ AI 破茧提示</strong><br/>
        ${state.aiInsight.echoAlert ? `${escapeHtml(state.aiInsight.echoAlert)}<br/>` : ''}
        ${state.aiInsight.counterPerspective ? `<span>另一视角：${escapeHtml(state.aiInsight.counterPerspective)}</span>` : ''}
      </div>`
    : '';

  // Deep-reading book recommendations section
  let booksSectionHtml = '';
  if (state.settings.serendipity.enableBookRecommendations !== false) {
    const bookData = getBooksToDisplay(profile);
    const aiEnabled = Boolean(state.settings.ai.enabled && state.settings.ai.enableBookRecommendations !== false);
    const headerTitle = bookData.source === 'ai'
      ? '📚 AI 深度思考书单'
      : '📚 深度思考书单';
    const summaryText = bookData.summary
      || (profile.totalItems >= 3
        ? `你常看「${profile.dominant.label}」(${profile.dominant.percent}%)，推荐用整本书把碎片热点升维为系统思考${aiEnabled ? '' : '（开启 AI 可结合近期话题定制）'}`
        : '跳出碎片信息流，用深度阅读建立长期认知框架');

    const bookCardsHtml = state.bookLoading
      ? '<div style="font-size:12px;color:var(--ub-muted);padding:8px 0">✨ AI 正在结合你近期常看的话题挑选深度书籍…</div>'
      : bookData.books.map((book) => {
          const isCross = book.angle === '破茧跨界';
          return `
            <a class="unbubble-book-card" href="${escapeHtml(buildBookSearchUrl(book))}" target="_blank" rel="noopener noreferrer">
              <div class="unbubble-book-top">
                <div class="unbubble-book-title">《${escapeHtml(book.title)}》</div>
                <span class="unbubble-book-angle ${isCross ? 'cross' : ''}">${escapeHtml(book.angle || '深挖本质')}</span>
              </div>
              ${book.author ? `<div class="unbubble-book-author">${escapeHtml(book.author)}</div>` : ''}
              ${book.reason ? `<div class="unbubble-book-reason">${escapeHtml(book.reason)}</div>` : ''}
              ${book.question ? `<div class="unbubble-book-question">💭 ${escapeHtml(book.question)}</div>` : ''}
            </a>
          `;
        }).join('');

    booksSectionHtml = `
      <div class="unbubble-section-head">
        <span>${headerTitle}</span>
        <button type="button" class="unbubble-btn-mini" id="ub-book-refresh" ${state.bookLoading ? 'disabled' : ''}>
          ${aiEnabled ? '✨ AI 换一批' : '换一批'}
        </button>
      </div>
      <div class="unbubble-book-summary">${escapeHtml(summaryText)}</div>
      <div class="unbubble-book-list">${bookCardsHtml}</div>
    `;
  }

  const picks = selectDiverseItems(state.rssItems, 3, state.rssSeed);
  const rssHtml = picks.length
    ? picks.map((item) => `
        <a class="unbubble-rss-item" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">
          <div class="unbubble-rss-cat">${escapeHtml(item.category)} · ${escapeHtml(item.sourceName)}</div>
          <div class="unbubble-rss-title">${escapeHtml(item.title)}</div>
        </a>
      `).join('')
    : `<div style="font-size:12px;color:var(--ub-muted)">正在拉取跨领域 RSS 源，或前往插件设置添加订阅…</div>`;

  const lists = state.settings.serendipity.curatedLists || [];
  const listsHtml = lists.length
    ? `<div class="unbubble-section-head"><span>精选 Lists 快捷切换</span></div>
       <div class="unbubble-list-chips">
         ${lists.map((l) => `<a class="unbubble-list-chip" href="${escapeHtml(l.url)}">${escapeHtml(l.name)}</a>`).join('')}
       </div>`
    : '';

  const aiSummarizeBtn = state.settings.ai.enabled && state.foldedTweetStore.size >= 2
    ? `<button type="button" class="unbubble-btn-mini" id="ub-ai-summarize">✨ 总结 ${state.foldedTweetStore.size} 条折叠</button>`
    : '';

  sidebarCardEl.classList.toggle('ub-collapsed', state.sidebarCollapsed);
  sidebarCardEl.innerHTML = `
    <div class="unbubble-sb-header">
      <div class="unbubble-sb-title">🫧 破茧仪表盘</div>
      <div class="unbubble-sb-header-right">
        <span class="unbubble-score-pill ${scoreClass}">多样性 ${diversity.score}/100</span>
        <button type="button" class="unbubble-btn-mini muted" id="ub-sb-collapse">${state.sidebarCollapsed ? '展开' : '收起'}</button>
      </div>
    </div>
    <div class="unbubble-sb-body">
      <div class="unbubble-sb-stats">
        <div class="unbubble-stat-box">
          <div class="unbubble-stat-val">${mins}m</div>
          <div class="unbubble-stat-lbl">今日已刷</div>
        </div>
        <div class="unbubble-stat-box">
          <div class="unbubble-stat-val">${state.dayStats.tweetsViewed || 0}</div>
          <div class="unbubble-stat-lbl">已看内容</div>
        </div>
        <div class="unbubble-stat-box">
          <div class="unbubble-stat-val">${state.dayStats.tweetsFolded || 0}</div>
          <div class="unbubble-stat-lbl">已折叠重复</div>
        </div>
      </div>
      <div class="unbubble-diet-bar">${barHtml}</div>
      <div class="unbubble-diet-legend">${legendHtml || '<span>继续浏览后生成今日信息饮食分布</span>'}</div>
      ${warningHtml}
      ${aiHtml}
      <div id="ub-ai-summary-slot">${state.aiSummaryHtml}</div>
      ${booksSectionHtml}
      <div class="unbubble-section-head">
        <span>跨领域破茧阅读</span>
        <div style="display:flex;gap:6px">
          ${aiSummarizeBtn}
          <button type="button" class="unbubble-btn-mini" id="ub-rss-shuffle">换一批</button>
        </div>
      </div>
      <div class="unbubble-rss-list">${rssHtml}</div>
      ${listsHtml}
    </div>
  `;

  sidebarCardEl.scrollTop = prevScrollTop;

  sidebarCardEl.querySelector('#ub-sb-collapse')?.addEventListener('click', () => {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    renderSidebarPanel(true);
    positionSidebarPanel();
  });

  sidebarCardEl.querySelector('#ub-book-refresh')?.addEventListener('click', async () => {
    state.bookSeed += 1;
    if (state.settings.ai.enabled && state.settings.ai.enableBookRecommendations !== false) {
      await requestBookRecommendations(true);
    } else {
      renderSidebarPanel(true);
    }
  });

  sidebarCardEl.querySelector('#ub-rss-shuffle')?.addEventListener('click', async () => {
    state.rssSeed += 1;
    if (state.rssItems.length === 0) {
      const res = await sendMessage({ type: 'GET_RSS_ITEMS', force: true });
      if (res?.ok && res.rssCache?.items) state.rssItems = res.rssCache.items;
    }
    renderSidebarPanel(true);
  });

  sidebarCardEl.querySelector('#ub-ai-summarize')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '总结中…';
    const tweets = [...state.foldedTweetStore.values()].slice(-12);
    const res = await sendMessage({ type: 'AI_SUMMARIZE_FOLDED', tweets });
    if (res?.ok && res.result) {
      const bullets = (res.result.bullets || []).map((b) => `<li>${escapeHtml(b)}</li>`).join('');
      state.aiSummaryHtml = `
        <div class="unbubble-ai-box">
          <strong>✨ 已折叠内容客观摘要</strong>
          <ul style="margin:6px 0 6px 16px;padding:0">${bullets}</ul>
          ${res.result.blindSpot ? `<div>盲区提醒：${escapeHtml(res.result.blindSpot)}</div>` : ''}
        </div>`;
      renderSidebarPanel(true);
    } else {
      btn.disabled = false;
      btn.textContent = '总结失败，重试';
    }
  });
}

// ---------- 4. Quota Guard, Grayscale & Mindful Pause Overlay ----------

function ensureCapsule() {
  if (!state.settings.enabled || !state.settings.quota.enabled) {
    if (capsuleEl) {
      capsuleEl.remove();
      capsuleEl = null;
    }
    return null;
  }
  if (!capsuleEl || !document.contains(capsuleEl)) {
    capsuleEl = document.createElement('div');
    capsuleEl.className = 'unbubble-capsule';
    document.documentElement.appendChild(capsuleEl);
  }
  return capsuleEl;
}

function showLockOverlay(quotaEval) {
  if (lockOverlayEl && document.contains(lockOverlayEl)) return;

  const reasonMap = {
    daily_time_limit: `你今天已在 X / 知乎累计浏览满 ${state.settings.quota.dailyMinutesLimit} 分钟。`,
    daily_tweets_limit: `你今天已累计浏览满 ${state.settings.quota.dailyTweetsLimit} 条内容。`,
    session_tweets_limit: `本次打开已连续刷完 ${state.settings.quota.sessionTweetsLimit} 条内容。`,
    focus_schedule: `当前处于你设定的专注免打扰时段（${state.settings.quota.focusStart} - ${state.settings.quota.focusEnd}）。`
  };

  const diversity = computeDiversityScore(state.dayStats.categories);
  const profile = getCurrentReadingProfile();
  const topBook = getBooksToDisplay(profile).books?.[0] || null;
  const picks = selectDiverseItems(state.rssItems, 2, state.rssSeed);
  const waitSec = Math.max(3, state.settings.quota.snoozeWaitSeconds ?? 10);
  const snoozeMins = state.settings.quota.snoozeMinutes || 5;

  lockOverlayEl = document.createElement('div');
  lockOverlayEl.className = 'unbubble-lock-overlay';
  lockOverlayEl.innerHTML = `
    <div class="unbubble-lock-card">
      <h2 class="unbubble-lock-title">🫧 先停下来深呼吸一下</h2>
      <p class="unbubble-lock-sub">${escapeHtml(reasonMap[quotaEval.reason] || '已达到本次浏览上限。')} 信息流永远刷不完，但你的注意力很宝贵。</p>
      <div class="unbubble-lock-metrics">
        <div class="unbubble-lock-metric">
          <strong>${Math.floor((state.dayStats.activeSeconds || 0) / 60)}m</strong>
          <span>今日浏览时长</span>
        </div>
        <div class="unbubble-lock-metric">
          <strong>${state.dayStats.tweetsFolded || 0}</strong>
          <span>已拦截重复内容</span>
        </div>
        <div class="unbubble-lock-metric">
          <strong>${diversity.score}</strong>
          <span>信息多样性指数</span>
        </div>
      </div>
      ${topBook ? `
        <div style="font-size:12px;color:#94a3b8;margin-bottom:8px;font-weight:600">📚 不如离开碎片信息流，花 20 分钟读读这本书：</div>
        <a class="unbubble-book-card" style="margin-bottom:14px" href="${escapeHtml(buildBookSearchUrl(topBook))}" target="_blank" rel="noopener noreferrer">
          <div class="unbubble-book-top">
            <div class="unbubble-book-title">《${escapeHtml(topBook.title)}》</div>
            <span class="unbubble-book-angle ${topBook.angle === '破茧跨界' ? 'cross' : ''}">${escapeHtml(topBook.angle || '深挖本质')}</span>
          </div>
          ${topBook.author ? `<div class="unbubble-book-author">${escapeHtml(topBook.author)}</div>` : ''}
          ${topBook.reason ? `<div class="unbubble-book-reason">${escapeHtml(topBook.reason)}</div>` : ''}
          ${topBook.question ? `<div class="unbubble-book-question">💭 ${escapeHtml(topBook.question)}</div>` : ''}
        </a>
      ` : ''}
      ${picks.length ? `
        <div style="font-size:12px;color:#94a3b8;margin-bottom:8px;font-weight:600">或者看看这些跨领域深度文章：</div>
        <div class="unbubble-rss-list">
          ${picks.map((item) => `
            <a class="unbubble-rss-item" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">
              <div class="unbubble-rss-cat">${escapeHtml(item.category)} · ${escapeHtml(item.sourceName)}</div>
              <div class="unbubble-rss-title">${escapeHtml(item.title)}</div>
            </a>
          `).join('')}
        </div>
      ` : ''}
      <div class="unbubble-lock-actions">
        <button type="button" class="unbubble-btn-primary" id="ub-leave-btn">休息一下，离开${SITE_DISPLAY_NAME}</button>
        <button type="button" class="unbubble-btn-secondary" id="ub-snooze-btn" disabled>临时加时 ${snoozeMins}m (${waitSec}s)</button>
      </div>
    </div>
  `;

  document.documentElement.appendChild(lockOverlayEl);
  document.documentElement.style.overflow = 'hidden';

  lockOverlayEl.querySelector('#ub-leave-btn')?.addEventListener('click', () => {
    location.href = 'about:blank';
  });

  const snoozeBtn = lockOverlayEl.querySelector('#ub-snooze-btn');
  let remaining = waitSec;
  clearInterval(snoozeTimerId);
  snoozeTimerId = setInterval(() => {
    remaining -= 1;
    if (!snoozeBtn || !document.contains(snoozeBtn)) {
      clearInterval(snoozeTimerId);
      return;
    }
    if (remaining <= 0) {
      clearInterval(snoozeTimerId);
      snoozeBtn.disabled = false;
      snoozeBtn.textContent = `临时加时 ${snoozeMins} 分钟`;
    } else {
      snoozeBtn.textContent = `临时加时 ${snoozeMins}m (${remaining}s)`;
    }
  }, 1000);

  snoozeBtn?.addEventListener('click', async () => {
    const res = await sendMessage({ type: 'SNOOZE_QUOTA', minutes: snoozeMins });
    if (res?.ok) {
      state.sessionState = res.sessionState;
      state.sessionTweets = 0; // reset current session batch counter on snooze
      hideLockOverlay();
      updateQuotaAndVisuals();
      showToast(`已临时加时 ${snoozeMins} 分钟，记得有意识地浏览`);
    }
  });
}

function hideLockOverlay() {
  clearInterval(snoozeTimerId);
  if (lockOverlayEl) {
    lockOverlayEl.remove();
    lockOverlayEl = null;
  }
  document.documentElement.style.overflow = '';
}

function updateQuotaAndVisuals() {
  if (!state.settings.enabled) {
    document.documentElement.style.setProperty('--ub-grayscale', '0%');
    hideLockOverlay();
    if (capsuleEl) capsuleEl.remove();
    return;
  }

  const q = evaluateQuotaState({
    quotaConfig: state.settings.quota,
    dayStats: state.dayStats,
    sessionTweets: state.sessionTweets,
    snoozeUntilMs: state.sessionState?.snoozeUntilMs || 0
  });

  document.documentElement.style.setProperty('--ub-grayscale', `${q.grayscalePercent}%`);

  const cap = ensureCapsule();
  if (cap) {
    const dotClass = q.progressRatio >= 0.9 ? 'danger' : q.progressRatio >= 0.7 ? 'warn' : '';
    const minsUsed = Math.floor((state.dayStats.activeSeconds || 0) / 60);
    const snoozeText = q.snoozed ? ` · 加时剩 ${Math.ceil(q.snoozeRemainingSeconds / 60)}m` : '';
    cap.innerHTML = `
      <span class="unbubble-capsule-dot ${dotClass}"></span>
      <span>本次 ${state.sessionTweets}/${state.settings.quota.sessionTweetsLimit} 条 · 今日 ${minsUsed}/${state.settings.quota.dailyMinutesLimit}m · 折叠 ${state.dayStats.tweetsFolded || 0}${snoozeText}</span>
    `;
  }

  if (q.locked) {
    showLockOverlay(q);
  } else {
    hideLockOverlay();
  }
}

// ---------- 5. Lifecycle & Initialization ----------

function bindUserActivity() {
  const markActive = () => {
    state.lastActivityAt = Date.now();
  };
  window.addEventListener('scroll', () => {
    markActive();
    schedulePositionSidebarPanel();
  }, { passive: true });
  window.addEventListener('resize', schedulePositionSidebarPanel, { passive: true });
  window.addEventListener('mousemove', markActive, { passive: true });
  window.addEventListener('keydown', markActive, { passive: true });
  window.addEventListener('click', () => {
    markActive();
    setTimeout(schedulePositionSidebarPanel, 80);
  }, { passive: true });
  document.addEventListener('focusin', schedulePositionSidebarPanel, true);
  document.addEventListener('focusout', () => setTimeout(schedulePositionSidebarPanel, 120), true);
}

function startTimers() {
  // Active time ticker (every 5 seconds)
  setInterval(() => {
    if (!state.settings.enabled) return;
    const isVisible = document.visibilityState === 'visible';
    const recentlyActive = Date.now() - state.lastActivityAt < 45_000;
    const isLocked = Boolean(lockOverlayEl && document.contains(lockOverlayEl));

    if (isVisible && recentlyActive && !isLocked) {
      queueTelemetry({ activeSeconds: 5 });
    }
    updateQuotaAndVisuals();
    renderSidebarPanel();
  }, 5000);

  // Sync telemetry to background storage every 10 seconds
  setInterval(() => {
    flushTelemetry();
  }, 10000);

  // SPA navigation detector
  setInterval(() => {
    if (location.pathname !== state.lastPath) {
      state.lastPath = location.pathname;
      state.redirectedListForPath = false;
      scanPage();
    }
  }, 600);

  window.addEventListener('beforeunload', () => {
    flushTelemetry();
  });
}

function startMutationObserver() {
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scanPage();
    });
  });

  const attach = () => {
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
      scanPage();
    } else {
      setTimeout(attach, 50);
    }
  };
  attach();
}

async function init() {
  applyRootClasses();
  bindUserActivity();

  try {
    const res = await sendMessage({ type: 'GET_STATE' });
    if (res?.ok) {
      state.settings = mergeSettings(res.settings);
      state.dayStats = res.dayStats || createEmptyDayStats();
      state.allStats = res.allStats || {};
      state.sessionState = res.sessionState || { snoozeUntilMs: 0 };
      state.rssItems = res.rssCache?.items || [];
      state.bookCache = res.bookCache || null;
    }
  } catch {
    // Fallback to defaults if background is still initializing
  }

  applyRootClasses();
  updateQuotaAndVisuals();
  startMutationObserver();
  startTimers();

  // Fetch RSS in background if cache is empty
  if (state.rssItems.length === 0) {
    sendMessage({ type: 'GET_RSS_ITEMS', force: false })
      .then((r) => {
        if (r?.ok && r.rssCache?.items?.length) {
          state.rssItems = r.rssCache.items;
          renderSidebarPanel();
        }
      })
      .catch(() => {});
  }

  extApi.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === 'SETTINGS_UPDATED' && msg.settings) {
      state.settings = mergeSettings(msg.settings);
      applyRootClasses();
      updateQuotaAndVisuals();
      ensureSidebarPanel();
      scanPage();
      renderSidebarPanel(true);
    } else if (msg.type === 'SESSION_UPDATED') {
      if (msg.sessionState) state.sessionState = msg.sessionState;
      if (msg.dayStats) state.dayStats = msg.dayStats;
      if (msg.resetSessionTweets) state.sessionTweets = 0;
      updateQuotaAndVisuals();
      renderSidebarPanel(true);
    }
  });
}

init();
