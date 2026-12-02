import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyTweetCategory, computeDiversityScore } from '../src/core/diet.js';

test('classifyTweetCategory classifies tech, finance, science, and other tweets', () => {
  assert.equal(classifyTweetCategory('OpenAI just released a new coding agent with better LLM benchmarks'), 'ai_tech');
  assert.equal(classifyTweetCategory('今天美股和比特币行情波动很大，大家注意投资风险'), 'finance_crypto');
  assert.equal(classifyTweetCategory('最新 Nature 论文探讨了神经科学与睡眠记忆的关系'), 'science_humanities');
  assert.equal(classifyTweetCategory('今天晚饭吃了番茄炒蛋'), 'other');
});

test('computeDiversityScore warns on filter bubble and scores balanced diet high', () => {
  const echoChamber = computeDiversityScore({ ai_tech: 18, finance_crypto: 2 });
  assert.equal(echoChamber.bubbleWarning, true);
  assert.ok(echoChamber.score < 35);
  assert.equal(echoChamber.dominant.id, 'ai_tech');

  const balanced = computeDiversityScore({
    ai_tech: 5,
    finance_crypto: 5,
    science_humanities: 5,
    design_life: 5,
    politics_society: 5
  });
  assert.equal(balanced.bubbleWarning, false);
  assert.equal(balanced.score, 100);
});
