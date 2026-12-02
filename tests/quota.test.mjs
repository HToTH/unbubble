import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateQuotaState, isInFocusWindow } from '../src/core/quota.js';

test('evaluateQuotaState progresses from normal to grayscale to locked', () => {
  const quotaConfig = {
    enabled: true,
    dailyMinutesLimit: 20,
    dailyTweetsLimit: 100,
    sessionTweetsLimit: 40,
    grayscaleStartRatio: 0.7,
    maxGrayscalePercent: 85,
    focusScheduleEnabled: false
  };

  // 50% usage -> normal, 0% grayscale
  const okState = evaluateQuotaState({
    quotaConfig,
    dayStats: { activeSeconds: 600, tweetsViewed: 20 },
    sessionTweets: 10
  });
  assert.equal(okState.locked, false);
  assert.equal(okState.grayscalePercent, 0);

  // 85% usage -> not locked, ~43% grayscale
  const grayState = evaluateQuotaState({
    quotaConfig,
    dayStats: { activeSeconds: 1020, tweetsViewed: 40 },
    sessionTweets: 15
  });
  assert.equal(grayState.locked, false);
  assert.ok(grayState.grayscalePercent > 35 && grayState.grayscalePercent < 55);

  // 100% session tweets -> locked
  const lockedState = evaluateQuotaState({
    quotaConfig,
    dayStats: { activeSeconds: 300, tweetsViewed: 40 },
    sessionTweets: 40
  });
  assert.equal(lockedState.locked, true);
  assert.equal(lockedState.reason, 'session_tweets_limit');

  // Snoozed -> unlocked temporarily
  const now = 1_700_000_000_000;
  const snoozedState = evaluateQuotaState({
    quotaConfig,
    dayStats: { activeSeconds: 1500, tweetsViewed: 120 },
    sessionTweets: 50,
    snoozeUntilMs: now + 180_000,
    nowMs: now
  });
  assert.equal(snoozedState.locked, false);
  assert.equal(snoozedState.snoozed, true);
});

test('isInFocusWindow handles weekday daytime and overnight schedules', () => {
  // Wednesday 10:30 local
  const wedMorning = new Date(2026, 11, 2, 10, 30, 0);
  // Sunday 10:30 local
  const sunMorning = new Date(2026, 11, 6, 10, 30, 0);

  const cfg = {
    focusScheduleEnabled: true,
    focusStart: '09:00',
    focusEnd: '12:00',
    focusWeekdaysOnly: true
  };
  assert.equal(isInFocusWindow(cfg, wedMorning), true);
  assert.equal(isInFocusWindow(cfg, sunMorning), false);

  const nightCfg = {
    focusScheduleEnabled: true,
    focusStart: '23:00',
    focusEnd: '07:00',
    focusWeekdaysOnly: false
  };
  assert.equal(isInFocusWindow(nightCfg, new Date(2026, 11, 2, 23, 30, 0)), true);
  assert.equal(isInFocusWindow(nightCfg, new Date(2026, 11, 2, 14, 0, 0)), false);
});
