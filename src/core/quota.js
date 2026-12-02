export function parseTimeToMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function isInFocusWindow(quotaConfig, now = new Date()) {
  if (!quotaConfig?.focusScheduleEnabled) return false;
  if (quotaConfig.focusWeekdaysOnly) {
    const day = now.getDay(); // 0=Sun, 6=Sat
    if (day === 0 || day === 6) return false;
  }
  const start = parseTimeToMinutes(quotaConfig.focusStart);
  const end = parseTimeToMinutes(quotaConfig.focusEnd);
  if (start === null || end === null || start === end) return false;

  const current = now.getHours() * 60 + now.getMinutes();
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight window (e.g. 23:00 - 07:00)
  return current >= start || current < end;
}

/**
 * Evaluates current quota state, grayscale level, and whether mindful pause should trigger.
 */
export function evaluateQuotaState({
  quotaConfig,
  dayStats,
  sessionTweets = 0,
  snoozeUntilMs = 0,
  nowMs = Date.now()
}) {
  if (!quotaConfig?.enabled) {
    return {
      locked: false,
      reason: 'disabled',
      progressRatio: 0,
      grayscalePercent: 0,
      remainingMinutes: Infinity,
      remainingDailyTweets: Infinity,
      remainingSessionTweets: Infinity
    };
  }

  const snoozed = snoozeUntilMs > nowMs;
  const nowDate = new Date(nowMs);

  // Focus schedule lock (unless snoozed)
  if (!snoozed && isInFocusWindow(quotaConfig, nowDate)) {
    return {
      locked: true,
      reason: 'focus_schedule',
      progressRatio: 1,
      grayscalePercent: quotaConfig.maxGrayscalePercent ?? 85,
      remainingMinutes: 0,
      remainingDailyTweets: 0,
      remainingSessionTweets: 0
    };
  }

  const activeSeconds = dayStats?.activeSeconds || 0;
  const dailyTweets = dayStats?.tweetsViewed || 0;

  const dailySecondsLimit = Math.max(60, (quotaConfig.dailyMinutesLimit || 25) * 60);
  const dailyTweetsLimit = Math.max(5, quotaConfig.dailyTweetsLimit || 100);
  const sessionTweetsLimit = Math.max(5, quotaConfig.sessionTweetsLimit || 35);

  const timeRatio = activeSeconds / dailySecondsLimit;
  const dailyTweetRatio = dailyTweets / dailyTweetsLimit;
  const sessionTweetRatio = sessionTweets / sessionTweetsLimit;

  const progressRatio = Math.max(timeRatio, dailyTweetRatio, sessionTweetRatio);

  let lockReason = null;
  if (!snoozed) {
    if (timeRatio >= 1) lockReason = 'daily_time_limit';
    else if (dailyTweetRatio >= 1) lockReason = 'daily_tweets_limit';
    else if (sessionTweetRatio >= 1) lockReason = 'session_tweets_limit';
  }

  const startRatio = quotaConfig.grayscaleStartRatio ?? 0.7;
  const maxGray = quotaConfig.maxGrayscalePercent ?? 85;
  let grayscalePercent = 0;

  if (progressRatio >= startRatio) {
    const span = Math.max(0.05, 1 - startRatio);
    const normalized = Math.min(1, (progressRatio - startRatio) / span);
    grayscalePercent = Math.round(normalized * maxGray);
  }

  return {
    locked: Boolean(lockReason),
    reason: lockReason || (snoozed ? 'snoozed' : 'ok'),
    snoozed,
    snoozeRemainingSeconds: snoozed ? Math.ceil((snoozeUntilMs - nowMs) / 1000) : 0,
    progressRatio: Math.min(1.5, progressRatio),
    grayscalePercent,
    remainingMinutes: Math.max(0, Math.ceil((dailySecondsLimit - activeSeconds) / 60)),
    remainingDailyTweets: Math.max(0, dailyTweetsLimit - dailyTweets),
    remainingSessionTweets: Math.max(0, sessionTweetsLimit - sessionTweets)
  };
}
