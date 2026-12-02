import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeUrl,
  tokenize,
  computeSimilarity,
  extractTopics,
  DeduplicationEngine
} from '../src/core/dedup.js';

test('normalizeUrl strips tracking parameters and trailing slashes', () => {
  assert.equal(
    normalizeUrl('https://www.example.com/article/ai/?utm_source=twitter&utm_medium=social&s=20'),
    'example.com/article/ai'
  );
  assert.equal(normalizeUrl('not-a-url'), '');
});

test('Chinese-English mixed text similarity catches paraphrased duplicates', () => {
  const t1 = tokenize('DeepSeek 刚刚开源了最新的推理模型 R2，在数学和编程基准上全面超越 GPT-4o，训练成本极低！');
  const t2 = tokenize('刚刚 DeepSeek 开源了最新推理模型 R2，数学和编程基准测试超越 GPT-4o，而且训练成本超低。');
  const t3 = tokenize('周末去京都看红叶，早上喝了一杯手冲咖啡，心情非常平静。');

  const simDup = computeSimilarity(t1, t2);
  const simDiff = computeSimilarity(t1, t3);

  assert.ok(simDup.jaccard >= 0.42 || simDup.containment >= 0.62, `expected duplicate similarity, got ${JSON.stringify(simDup)}`);
  assert.ok(simDiff.jaccard < 0.1, `expected low similarity, got ${JSON.stringify(simDiff)}`);
});

test('DeduplicationEngine folds muted keywords, same links, same quotes, duplicates, and topic saturation', () => {
  const engine = new DeduplicationEngine();
  const cfg = {
    enabled: true,
    similarityThreshold: 0.42,
    containmentThreshold: 0.62,
    maxPerTopic: 2,
    maxSameLink: 1,
    maxSameAuthorPerSession: 4,
    mutedKeywords: ['暴涨']
  };

  // 1. Muted keyword
  const rMute = engine.evaluate({ id: 'm1', author: 'a', text: '今天这个币又要暴涨十倍了' }, cfg);
  assert.equal(rMute.fold, true);
  assert.equal(rMute.reason, 'muted_keyword');

  // 2. First link passes, second same link folds
  const rLink1 = engine.evaluate({
    id: 'l1',
    author: 'alice',
    text: '推荐一篇很有意思的计算机历史长文',
    links: ['https://example.org/history?utm_source=x']
  }, cfg);
  assert.equal(rLink1.fold, false);

  const rLink2 = engine.evaluate({
    id: 'l2',
    author: 'bob',
    text: '这篇文章写得不错，值得一看',
    links: ['https://www.example.org/history/']
  }, cfg);
  assert.equal(rLink2.fold, true);
  assert.equal(rLink2.reason, 'same_link');

  // 3. Same quoted tweet folds on second occurrence
  const rQ1 = engine.evaluate({ id: 'q1', author: 'c1', text: '同意这个观点', quotedStatusId: '99999' }, cfg);
  const rQ2 = engine.evaluate({ id: 'q2', author: 'c2', text: '我也完全赞同', quotedStatusId: '99999' }, cfg);
  assert.equal(rQ1.fold, false);
  assert.equal(rQ2.fold, true);
  assert.equal(rQ2.reason, 'same_quote');

  // 4. Topic saturation (maxPerTopic = 2)
  const rT1 = engine.evaluate({ id: 't1', author: 'u1', text: '#QuantumPhysics 新实验验证了量子纠缠边界条件' }, cfg);
  const rT2 = engine.evaluate({ id: 't2', author: 'u2', text: '#QuantumPhysics 欧洲核子中心发布了新的年度预算报告' }, cfg);
  const rT3 = engine.evaluate({ id: 't3', author: 'u3', text: '#QuantumPhysics 一本面向大众的科普读物刚刚上市' }, cfg);
  assert.equal(rT1.fold, false);
  assert.equal(rT2.fold, false);
  assert.equal(rT3.fold, true);
  assert.equal(rT3.reason, 'topic_saturation');
});

test('extractTopics picks hashtags, proper English names, and Chinese bracketed topics while ignoring news prefixes', () => {
  const topics = extractTopics('【快讯】刚读完《人类简史》和 #OpenAI 关于 Claude 的最新对比 BREAKING');
  assert.ok(topics.includes('openai'));
  assert.ok(topics.includes('claude'));
  assert.ok(topics.includes('人类简史'));
  assert.ok(!topics.includes('快讯'));
  assert.ok(!topics.includes('breaking'));
});

test('Same news account posting distinct stories is never folded by author count alone', () => {
  const engine = new DeduplicationEngine();
  const cfg = { enabled: true, maxPerTopic: 3, maxSameLink: 1 };
  const stories = [
    '【快讯】日本央行宣布维持基准利率不变，日元汇率短线震荡',
    '【快讯】欧洲航天局发布木星冰月探测器最新轨道图像',
    '【快讯】上海港今年集装箱吞吐量再创同期历史新高',
    '【快讯】一项新的医学研究表明规律睡眠有助于降低心血管风险',
    '【快讯】法国南部启动新一代海底光缆铺设工程',
    '【快讯】澳大利亚气象局发布夏季高温预警提示农业防旱',
    '【快讯】世界羽联公布最新一期男子单打积分排名榜单'
  ];

  stories.forEach((text, i) => {
    const res = engine.evaluate({ id: `news_${i}`, author: 'GlobalNewsBot', text }, cfg);
    assert.equal(res.fold, false, `unexpected fold on story ${i}: ${JSON.stringify(res)}`);
  });

  // Duplicate story from the same news account SHOULD still be folded
  const dup = engine.evaluate({
    id: 'news_dup',
    author: 'GlobalNewsBot',
    text: '【快讯】日本央行刚刚宣布维持基准利率不变，日元汇率出现短线震荡'
  }, cfg);
  assert.equal(dup.fold, true);
  assert.equal(dup.reason, 'similar_text');
});

test('Same Zhihu question answered by multiple authors in feed folds after threshold', () => {
  const engine = new DeduplicationEngine();
  const cfg = { enabled: true, maxPerTopic: 3, maxSameLink: 1 };

  const a1 = engine.evaluate({
    id: 'zhihu_answer_1',
    author: '答主甲',
    text: '如何评价新一代固态电池量产进展？从电解质成本来看目前还有瓶颈。',
    groupId: 'zhihu_q_668899',
    groupLabel: '同一个知乎问题',
    groupTopic: '固态电池量产进展'
  }, cfg);
  const a2 = engine.evaluate({
    id: 'zhihu_answer_2',
    author: '答主乙',
    text: '我个人觉得未来三年车企大概率会先在高端车型上试水半固态方案。',
    groupId: 'zhihu_q_668899',
    groupLabel: '同一个知乎问题',
    groupTopic: '固态电池量产进展'
  }, cfg);

  assert.equal(a1.fold, false);
  assert.equal(a2.fold, true);
  assert.equal(a2.reason, 'same_quote');
  assert.match(a2.label, /同一个知乎问题已被刷到 2 次/);
});
