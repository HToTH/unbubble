import { sendMessage } from '../shared/browser-api.js';
import { DEFAULT_SETTINGS, mergeSettings } from '../shared/defaults.js';
import { computeDiversityScore } from '../core/diet.js';

let settings = mergeSettings(DEFAULT_SETTINGS);
let allStats = {};

function $(id) {
  return document.getElementById(id);
}

function showStatus(text, isError = false) {
  const el = $('save-status');
  el.textContent = text;
  el.style.color = isError ? '#f87171' : '#34d399';
  setTimeout(() => {
    if (el.textContent === text) el.textContent = '';
  }, 3000);
}

function renderKeywords() {
  const container = $('dd-keyword-list');
  container.innerHTML = '';
  const list = settings.dedup.mutedKeywords || [];
  if (list.length === 0) {
    container.innerHTML = '<span class="hint">暂无屏蔽词</span>';
    return;
  }
  list.forEach((kw, idx) => {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = kw;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '×';
    btn.addEventListener('click', () => {
      settings.dedup.mutedKeywords.splice(idx, 1);
      renderKeywords();
    });
    tag.appendChild(btn);
    container.appendChild(tag);
  });
}

function renderRssFeeds() {
  const container = $('rss-list');
  container.innerHTML = '';
  (settings.serendipity.rssFeeds || []).forEach((feed, idx) => {
    const row = document.createElement('div');
    row.className = 'item-row';

    const meta = document.createElement('div');
    meta.className = 'item-meta';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = feed.enabled !== false;
    cb.addEventListener('change', () => {
      feed.enabled = cb.checked;
    });

    const info = document.createElement('div');
    info.style.minWidth = '0';
    info.innerHTML = `<div><strong>${feed.name}</strong> <span class="hint">(${feed.category || '综合'})</span></div><div class="item-url">${feed.url}</div>`;

    meta.append(cb, info);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn danger';
    del.textContent = '删除';
    del.addEventListener('click', () => {
      settings.serendipity.rssFeeds.splice(idx, 1);
      renderRssFeeds();
    });

    row.append(meta, del);
    container.appendChild(row);
  });
}

function renderCuratedLists() {
  const container = $('curated-lists');
  container.innerHTML = '';
  const lists = settings.serendipity.curatedLists || [];
  if (lists.length === 0) {
    container.innerHTML = '<div class="hint">尚未添加精选 X Lists。你可以把高质量领域的 X List 链接填在下方，侧边栏将提供一键切换。</div>';
    return;
  }
  lists.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'item-row';
    const info = document.createElement('div');
    info.innerHTML = `<strong>${item.name}</strong><div class="item-url">${item.url}</div>`;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn danger';
    del.textContent = '删除';
    del.addEventListener('click', () => {
      settings.serendipity.curatedLists.splice(idx, 1);
      renderCuratedLists();
    });
    row.append(info, del);
    container.appendChild(row);
  });
}

function renderHistory() {
  const container = $('history-table');
  const days = Object.keys(allStats || {}).sort().reverse().slice(0, 7);
  if (days.length === 0) {
    container.innerHTML = '<div class="hint">暂无历史记录。打开 x.com 浏览后会自动记录。</div>';
    return;
  }
  container.innerHTML = days.map((dayKey) => {
    const d = allStats[dayKey];
    const div = computeDiversityScore(d.categories);
    const mins = Math.floor((d.activeSeconds || 0) / 60);
    const topCat = div.dominant ? `${div.dominant.label} ${div.dominant.percent}%` : '无数据';
    return `
      <div class="history-row">
        <strong>${dayKey}</strong>
        <span>⏱ ${mins}m</span>
        <span>👀 ${d.tweetsViewed || 0} 条</span>
        <span>🫧 折 ${d.tweetsFolded || 0}</span>
        <span>多样性 <strong>${div.score}/100</strong>（主领域：${topCat}）</span>
      </div>
    `;
  }).join('');
}

function populateForm() {
  const fc = settings.feedCleaner;
  $('fc-blockForYou').checked = Boolean(fc.blockForYou);
  $('fc-hideTrending').checked = Boolean(fc.hideTrending);
  $('fc-hideWhoToFollow').checked = Boolean(fc.hideWhoToFollow);
  $('fc-hidePromoted').checked = Boolean(fc.hidePromoted);
  $('fc-hidePremiumUpsell').checked = Boolean(fc.hidePremiumUpsell);
  $('fc-hideExploreNav').checked = Boolean(fc.hideExploreNav);
  $('fc-hideEngagementMetrics').checked = Boolean(fc.hideEngagementMetrics);
  $('fc-landingMode').value = fc.defaultLandingMode || 'following';
  $('fc-defaultListUrl').value = fc.defaultListUrl || '';

  const dd = settings.dedup;
  $('dd-enabled').checked = Boolean(dd.enabled);
  $('dd-maxPerTopic').value = dd.maxPerTopic ?? 3;
  $('dd-maxSameLink').value = dd.maxSameLink ?? 1;
  $('dd-similarity').value = dd.similarityThreshold ?? 0.42;
  $('dd-sim-label').textContent = `${Math.round((dd.similarityThreshold ?? 0.42) * 100)}%`;

  const qt = settings.quota;
  $('qt-enabled').checked = Boolean(qt.enabled);
  $('qt-dailyMinutes').value = qt.dailyMinutesLimit ?? 25;
  $('qt-dailyTweets').value = qt.dailyTweetsLimit ?? 100;
  $('qt-sessionTweets').value = qt.sessionTweetsLimit ?? 35;
  $('qt-grayStart').value = Math.round((qt.grayscaleStartRatio ?? 0.7) * 100);
  $('qt-snoozeMin').value = qt.snoozeMinutes ?? 5;
  $('qt-snoozeWait').value = qt.snoozeWaitSeconds ?? 10;
  $('qt-focusEnabled').checked = Boolean(qt.focusScheduleEnabled);
  $('qt-focusStart').value = qt.focusStart || '09:00';
  $('qt-focusEnd').value = qt.focusEnd || '12:00';
  $('qt-focusWeekdays').checked = Boolean(qt.focusWeekdaysOnly);

  $('sr-showPanel').checked = Boolean(settings.serendipity.showSidebarPanel);
  $('sr-enableBooks').checked = settings.serendipity.enableBookRecommendations !== false;

  const ai = settings.ai;
  $('ai-enabled').checked = Boolean(ai.enabled);
  $('ai-provider').value = ai.provider || 'openai';
  $('ai-model').value = ai.model || '';
  $('ai-baseUrl').value = ai.baseUrl || '';
  $('ai-apiKey').value = ai.apiKey || '';
  $('ai-batchSize').value = ai.batchSize ?? 8;

  renderKeywords();
  renderRssFeeds();
  renderCuratedLists();
  renderHistory();
}

function readFormIntoSettings() {
  settings.feedCleaner = {
    blockForYou: $('fc-blockForYou').checked,
    hideTrending: $('fc-hideTrending').checked,
    hideWhoToFollow: $('fc-hideWhoToFollow').checked,
    hidePromoted: $('fc-hidePromoted').checked,
    hidePremiumUpsell: $('fc-hidePremiumUpsell').checked,
    hideExploreNav: $('fc-hideExploreNav').checked,
    hideEngagementMetrics: $('fc-hideEngagementMetrics').checked,
    defaultLandingMode: $('fc-landingMode').value,
    defaultListUrl: $('fc-defaultListUrl').value.trim()
  };

  settings.dedup = {
    ...settings.dedup,
    enabled: $('dd-enabled').checked,
    maxPerTopic: Number($('dd-maxPerTopic').value) || 3,
    maxSameLink: Number($('dd-maxSameLink').value) || 1,
    similarityThreshold: Number($('dd-similarity').value) || 0.42
  };

  settings.quota = {
    ...settings.quota,
    enabled: $('qt-enabled').checked,
    dailyMinutesLimit: Number($('qt-dailyMinutes').value) || 25,
    dailyTweetsLimit: Number($('qt-dailyTweets').value) || 100,
    sessionTweetsLimit: Number($('qt-sessionTweets').value) || 35,
    grayscaleStartRatio: Math.min(0.95, Math.max(0.3, (Number($('qt-grayStart').value) || 70) / 100)),
    snoozeMinutes: Number($('qt-snoozeMin').value) || 5,
    snoozeWaitSeconds: Number($('qt-snoozeWait').value) || 10,
    focusScheduleEnabled: $('qt-focusEnabled').checked,
    focusStart: $('qt-focusStart').value || '09:00',
    focusEnd: $('qt-focusEnd').value || '12:00',
    focusWeekdaysOnly: $('qt-focusWeekdays').checked
  };

  settings.serendipity.showSidebarPanel = $('sr-showPanel').checked;
  settings.serendipity.enableBookRecommendations = $('sr-enableBooks').checked;

  settings.ai = {
    ...settings.ai,
    enabled: $('ai-enabled').checked,
    provider: $('ai-provider').value,
    model: $('ai-model').value.trim(),
    baseUrl: $('ai-baseUrl').value.trim(),
    apiKey: $('ai-apiKey').value.trim(),
    batchSize: Number($('ai-batchSize').value) || 8
  };
}

async function init() {
  const res = await sendMessage({ type: 'GET_STATE' });
  if (res?.ok) {
    settings = mergeSettings(res.settings);
    allStats = res.allStats || {};
  }
  populateForm();

  $('dd-similarity').addEventListener('input', (e) => {
    $('dd-sim-label').textContent = `${Math.round(Number(e.target.value) * 100)}%`;
  });

  $('ai-provider').addEventListener('change', (e) => {
    const p = e.target.value;
    if (p === 'openai') {
      $('ai-baseUrl').value = 'https://api.openai.com/v1';
      $('ai-model').value = 'gpt-4o-mini';
    } else if (p === 'gemini') {
      $('ai-baseUrl').value = '';
      $('ai-model').value = 'gemini-2.0-flash';
    } else if (p === 'ollama') {
      $('ai-baseUrl').value = 'http://localhost:11434';
      $('ai-model').value = 'qwen2.5:7b';
    }
  });

  $('btn-add-keyword').addEventListener('click', () => {
    const input = $('dd-new-keyword');
    const kw = input.value.trim();
    if (!kw) return;
    if (!settings.dedup.mutedKeywords.includes(kw)) {
      settings.dedup.mutedKeywords.push(kw);
      renderKeywords();
    }
    input.value = '';
  });

  $('btn-add-rss').addEventListener('click', () => {
    const name = $('rss-new-name').value.trim();
    const category = $('rss-new-cat').value.trim() || '跨领域';
    const url = $('rss-new-url').value.trim();
    if (!name || !/^https?:\/\//i.test(url)) {
      showStatus('请填写有效的 RSS 名称和 URL', true);
      return;
    }
    settings.serendipity.rssFeeds.push({
      id: `custom_${Date.now()}`,
      name,
      category,
      url,
      enabled: true
    });
    $('rss-new-name').value = '';
    $('rss-new-cat').value = '';
    $('rss-new-url').value = '';
    renderRssFeeds();
  });

  $('btn-add-list').addEventListener('click', () => {
    const name = $('list-new-name').value.trim();
    const url = $('list-new-url').value.trim();
    if (!name || !/^https:\/\/(x|twitter)\.com\//i.test(url)) {
      showStatus('请填写列表名称和有效的 x.com List 链接', true);
      return;
    }
    settings.serendipity.curatedLists.push({ name, url });
    $('list-new-name').value = '';
    $('list-new-url').value = '';
    renderCuratedLists();
  });

  $('btn-refresh-rss').addEventListener('click', async () => {
    readFormIntoSettings();
    await sendMessage({ type: 'UPDATE_SETTINGS', settings });
    const msgEl = $('rss-test-msg');
    msgEl.textContent = '正在拉取 RSS 源…';
    const r = await sendMessage({ type: 'GET_RSS_ITEMS', force: true });
    if (r?.ok) {
      const count = r.rssCache?.items?.length || 0;
      const errCount = r.rssCache?.errors?.length || 0;
      msgEl.textContent = `拉取完成：共获取 ${count} 篇跨领域文章${errCount ? `（${errCount} 个源超时或不可达）` : ''}。`;
    } else {
      msgEl.textContent = `拉取失败：${r?.error || '未知错误'}`;
    }
  });

  $('btn-test-ai').addEventListener('click', async () => {
    readFormIntoSettings();
    const out = $('ai-test-result');
    out.textContent = '测试连接中…';
    out.style.color = '#94a3b8';
    const r = await sendMessage({ type: 'AI_TEST_CONNECTION', aiConfig: settings.ai });
    if (r?.ok) {
      out.textContent = '✅ 连接成功！';
      out.style.color = '#34d399';
    } else {
      out.textContent = `❌ 连接失败：${r?.error || '请检查地址、模型名或 Key'}`;
      out.style.color = '#f87171';
    }
  });

  $('btn-save').addEventListener('click', async () => {
    readFormIntoSettings();
    const r = await sendMessage({ type: 'UPDATE_SETTINGS', settings });
    if (r?.ok) {
      showStatus('已保存并实时同步到所有 X 标签页');
    } else {
      showStatus(`保存失败：${r?.error}`, true);
    }
  });

  $('btn-reset-defaults').addEventListener('click', async () => {
    settings = mergeSettings(DEFAULT_SETTINGS);
    populateForm();
    await sendMessage({ type: 'UPDATE_SETTINGS', settings });
    showStatus('已恢复默认设置');
  });
}

init();
