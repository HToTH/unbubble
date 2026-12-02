import { extApi, sendMessage } from '../shared/browser-api.js';
import { computeDiversityScore } from '../core/diet.js';

let currentSettings = null;
let currentDayStats = null;

function $(id) {
  return document.getElementById(id);
}

function render() {
  if (!currentSettings || !currentDayStats) return;

  $('master-enabled').checked = Boolean(currentSettings.enabled);
  $('toggle-foryou').checked = Boolean(currentSettings.feedCleaner.blockForYou);
  $('toggle-dedup').checked = Boolean(currentSettings.dedup.enabled);
  $('toggle-quota').checked = Boolean(currentSettings.quota.enabled);
  $('toggle-metrics').checked = Boolean(currentSettings.feedCleaner.hideEngagementMetrics);
  $('toggle-sidebar').checked = Boolean(currentSettings.serendipity.showSidebarPanel);
  $('toggle-ai').checked = Boolean(currentSettings.ai.enabled);

  const aiReady = currentSettings.ai.provider === 'ollama' || Boolean(currentSettings.ai.apiKey);
  $('ai-mode-hint').textContent = aiReady ? `(${currentSettings.ai.provider})` : '(需先填 Key)';

  const mins = Math.floor((currentDayStats.activeSeconds || 0) / 60);
  $('stat-time').textContent = `${mins}m`;
  $('stat-time-limit').textContent = `上限 ${currentSettings.quota.dailyMinutesLimit}m`;
  $('stat-viewed').textContent = String(currentDayStats.tweetsViewed || 0);
  $('stat-folded').textContent = String(currentDayStats.tweetsFolded || 0);
  $('stat-foryou').textContent = String(currentDayStats.forYouBlocked || 0);

  const div = computeDiversityScore(currentDayStats.categories);
  const badge = $('diversity-badge');
  badge.textContent = `多样性 ${div.score}/100`;
  badge.className = `badge ${div.score < 45 ? 'danger' : div.score < 68 ? 'warn' : ''}`;

  const bar = $('diet-bar');
  bar.innerHTML = div.breakdown.length
    ? div.breakdown.map((c) => `<div style="width:${c.percent}%;background:${c.color}"></div>`).join('')
    : '<div style="width:100%;background:rgba(148,163,184,0.2)"></div>';

  const legend = $('diet-legend');
  legend.innerHTML = div.breakdown.length
    ? div.breakdown.slice(0, 4).map((c) => `<span><i class="dot" style="background:${c.color}"></i>${c.label} ${c.percent}%</span>`).join('')
    : '<span class="muted">打开 x.com 浏览后将自动生成今日信息饮食分布</span>';

  const warn = $('bubble-warning');
  if (div.bubbleWarning && div.dominant) {
    warn.classList.remove('hidden');
    warn.textContent = `⚠️ 茧房提醒：今日「${div.dominant.label}」占比已达 ${div.dominant.percent}%，建议切换跨领域列表或阅读 RSS。`;
  } else {
    warn.classList.add('hidden');
  }
}

async function saveSettings() {
  const res = await sendMessage({ type: 'UPDATE_SETTINGS', settings: currentSettings });
  if (res?.ok && res.settings) {
    currentSettings = res.settings;
    render();
  }
}

async function init() {
  const res = await sendMessage({ type: 'GET_STATE' });
  if (!res?.ok) return;
  currentSettings = res.settings;
  currentDayStats = res.dayStats;
  render();

  $('master-enabled').addEventListener('change', (e) => {
    currentSettings.enabled = e.target.checked;
    saveSettings();
  });

  $('toggle-foryou').addEventListener('change', (e) => {
    currentSettings.feedCleaner.blockForYou = e.target.checked;
    currentSettings.feedCleaner.hideTrending = e.target.checked;
    currentSettings.feedCleaner.hideWhoToFollow = e.target.checked;
    saveSettings();
  });

  $('toggle-dedup').addEventListener('change', (e) => {
    currentSettings.dedup.enabled = e.target.checked;
    saveSettings();
  });

  $('toggle-quota').addEventListener('change', (e) => {
    currentSettings.quota.enabled = e.target.checked;
    saveSettings();
  });

  $('toggle-metrics').addEventListener('change', (e) => {
    currentSettings.feedCleaner.hideEngagementMetrics = e.target.checked;
    saveSettings();
  });

  $('toggle-sidebar').addEventListener('change', (e) => {
    currentSettings.serendipity.showSidebarPanel = e.target.checked;
    saveSettings();
  });

  $('toggle-ai').addEventListener('change', (e) => {
    if (e.target.checked && currentSettings.ai.provider !== 'ollama' && !currentSettings.ai.apiKey) {
      e.target.checked = false;
      extApi.runtime.openOptionsPage();
      return;
    }
    currentSettings.ai.enabled = e.target.checked;
    saveSettings();
  });

  $('btn-reset-quota').addEventListener('click', async () => {
    const r = await sendMessage({ type: 'RESET_TODAY_QUOTA' });
    if (r?.ok) {
      currentDayStats = r.dayStats;
      render();
    }
  });

  $('btn-open-options').addEventListener('click', () => {
    extApi.runtime.openOptionsPage();
  });
}

init();
