const EN_STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'just', 'about',
  'what', 'your', 'they', 'will', 'more', 'are', 'was', 'not', 'you', 'all',
  'can', 'one', 'out', 'but', 'his', 'her', 'she', 'him', 'its', 'our', 'who',
  'how', 'why', 'when', 'where', 'been', 'were', 'would', 'could', 'should',
  'into', 'than', 'then', 'them', 'some', 'very', 'like', 'also', 'only',
  'over', 'such', 'here', 'there', 'now', 'new', 'get', 'got', 'see', 'make',
  'really', 'think', 'know', 'time', 'people', 'good', 'best', 'much', 'most',
  'http', 'https', 'www', 'com', 'org', 'net', 'twitter', 'status'
]);

const CJK_STOPWORDS = new Set([
  '这个', '那个', '可以', '真的', '觉得', '感觉', '一下', '大家', '今天', '昨天',
  '明天', '一个', '两个', '没有', '不是', '就是', '还是', '但是', '因为', '所以',
  '如果', '已经', '非常', '为什么', '什么', '怎么', '如何', '可能', '应该', '需要',
  '开始', '现在', '目前', '其实', '或者', '自己', '我们', '你们', '他们', '她们',
  '这些', '那些', '比较', '很多', '一些', '已经', '正在', '之后', '之前', '时候',
  '地方', '问题', '东西', '事情', '发现', '看到', '知道', '希望', '认为', '表示',
  '转发', '评论', '点赞', '收藏', '关注', '分享', '一下', '确实', '完全', '直接'
]);

const TRACKING_PARAMS = new Set([
  's', 't', 'ref', 'ref_src', 'ref_url', 'fbclid', 'gclid', 'mc_cid', 'mc_eid'
]);

export function normalizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const u = new URL(rawUrl.trim());
    if (!['http:', 'https:'].includes(u.protocol)) return '';
    // Ignore bare x.com / twitter.com profile or internal navigation links unless status
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    for (const key of [...u.searchParams.keys()]) {
      if (key.startsWith('utm_') || TRACKING_PARAMS.has(key.toLowerCase())) {
        u.searchParams.delete(key);
      }
    }
    const cleanPath = u.pathname.replace(/\/+$/, '');
    const query = u.searchParams.toString();
    return `${host}${cleanPath}${query ? `?${query}` : ''}`;
  } catch {
    return '';
  }
}

export function cleanTextForTokens(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/@[a-zA-Z0-9_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(text) {
  const cleaned = cleanTextForTokens(text);
  const tokens = new Set();
  if (!cleaned) return tokens;

  // Latin / alphanumeric tokens
  const latinMatches = cleaned.toLowerCase().match(/[a-z0-9][a-z0-9+#._-]{1,}/g) || [];
  const filteredLatin = [];
  for (const word of latinMatches) {
    if (word.length < 2) continue;
    if (/^\d+$/.test(word)) continue;
    if (EN_STOPWORDS.has(word)) continue;
    tokens.add(word);
    filteredLatin.push(word);
  }
  for (let i = 0; i < filteredLatin.length - 1; i++) {
    tokens.add(`${filteredLatin[i]}_${filteredLatin[i + 1]}`);
  }

  // CJK character bigrams
  const cjkRuns = cleaned.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length - 1; i++) {
      const bi = run.slice(i, i + 2);
      if (!CJK_STOPWORDS.has(bi)) {
        tokens.add(bi);
      }
    }
  }

  return tokens;
}

export function computeSimilarity(tokensA, tokensB) {
  if (!tokensA || !tokensB || tokensA.size < 4 || tokensB.size < 4) {
    return { jaccard: 0, containment: 0 };
  }
  let intersection = 0;
  const [smaller, larger] = tokensA.size <= tokensB.size
    ? [tokensA, tokensB]
    : [tokensB, tokensA];

  for (const tok of smaller) {
    if (larger.has(tok)) intersection++;
  }
  if (intersection === 0) return { jaccard: 0, containment: 0 };

  const union = tokensA.size + tokensB.size - intersection;
  return {
    jaccard: intersection / union,
    containment: intersection / smaller.size
  };
}

const TOPIC_STOPWORDS = new Set([
  // Generic news / editorial prefixes that appear on unrelated news tweets
  '快讯', '突发', '重磅', '独家', '新闻', '资讯', '速报', '早报', '晚报', '日报',
  '热点', '公告', '通知', '提醒', '视频', '图片', '图集', '转发', '推荐', '分享',
  '深度', '观点', '科普', '翻译', '总结', '教程', '干货', '实测', '评测', '长文',
  'breaking', 'update', 'updates', 'news', 'alert', 'alerts', 'report', 'reports',
  'thread', 'watch', 'video', 'photo', 'live', 'official', 'exclusive', 'analysis',
  'opinion', 'summary', 'guide', 'tips', 'today', 'tonight', 'daily', 'weekly',
  'announcement', 'launch', 'released', 'release', 'just', 'new', 'now', 'via'
]);

export function extractTopics(text) {
  const cleaned = cleanTextForTokens(text);
  const topics = new Set();
  if (!cleaned) return [];

  // 1. Hashtags & Cashtags
  const tags = cleaned.match(/(?:#[\p{L}\p{N}_]{2,24}|\$[A-Za-z]{2,8})/gu) || [];
  for (const t of tags) {
    const norm = t.replace(/^[#$]/, '').toLowerCase();
    if (!TOPIC_STOPWORDS.has(norm) && !EN_STOPWORDS.has(norm)) {
      topics.add(norm);
    }
  }

  // 2. Proper-noun-like English terms / AI & tech model names (e.g., DeepSeek, GPT-5, OpenAI, Claude)
  const properEn = cleaned.match(/\b(?:[A-Z][a-zA-Z0-9-]{2,}|[A-Z]{2,}[0-9-]*)\b/g) || [];
  for (const w of properEn) {
    const low = w.toLowerCase();
    if (!EN_STOPWORDS.has(low) && !TOPIC_STOPWORDS.has(low) && low.length >= 3) {
      topics.add(low);
    }
  }

  // 3. Explicit quoted/bracketed Chinese topics like 「...」 《...》 【...】
  const bracketed = cleaned.match(/[「《【]([^」》】]{2,12})[」》】]/g) || [];
  for (const b of bracketed) {
    const inner = b.slice(1, -1).trim();
    const low = inner.toLowerCase();
    if (inner.length >= 2 && !CJK_STOPWORDS.has(inner) && !TOPIC_STOPWORDS.has(low)) {
      topics.add(low);
    }
  }

  return [...topics].slice(0, 6);
}

export class DeduplicationEngine {
  constructor(maxWindowSize = 250) {
    this.maxWindowSize = maxWindowSize;
    this.seenTweets = [];
    this.decisions = new Map();
    this.linkCounts = new Map();
    this.quoteCounts = new Map();
    this.topicCounts = new Map();
    this.authorCounts = new Map();
  }

  reset() {
    this.seenTweets = [];
    this.decisions.clear();
    this.linkCounts.clear();
    this.quoteCounts.clear();
    this.topicCounts.clear();
    this.authorCounts.clear();
  }

  evaluate(tweet, config = {}) {
    if (!tweet || !tweet.id) {
      return { fold: false, reason: 'invalid' };
    }
    if (this.decisions.has(tweet.id)) {
      return this.decisions.get(tweet.id);
    }

    const {
      enabled = true,
      similarityThreshold = 0.42,
      containmentThreshold = 0.62,
      maxPerTopic = 3,
      maxSameLink = 1,
      mutedKeywords = []
    } = config;

    if (!enabled) {
      const res = { fold: false, reason: 'disabled' };
      this.decisions.set(tweet.id, res);
      return res;
    }

    const fullText = [tweet.text || '', tweet.quotedText || ''].join(' ').trim();
    const lowerText = fullText.toLowerCase();

    // 1. Muted keywords
    for (const rawKw of mutedKeywords) {
      const kw = (rawKw || '').trim().toLowerCase();
      if (kw && lowerText.includes(kw)) {
        const res = {
          fold: true,
          reason: 'muted_keyword',
          label: `命中屏蔽词「${rawKw.trim()}」`,
          topic: rawKw.trim()
        };
        this.decisions.set(tweet.id, res);
        return res;
      }
    }

    // 2. Same quoted tweet / same Zhihu question
    const groupId = tweet.quotedStatusId || tweet.groupId || '';
    if (groupId && maxSameLink > 0) {
      const qCount = this.quoteCounts.get(groupId) || 0;
      if (qCount >= maxSameLink) {
        this.quoteCounts.set(groupId, qCount + 1);
        const groupPrefix = tweet.groupLabel || '同一条引用推文';
        const res = {
          fold: true,
          reason: 'same_quote',
          label: `${groupPrefix}已被刷到 ${qCount + 1} 次`,
          topic: tweet.groupTopic || groupId
        };
        this.decisions.set(tweet.id, res);
        return res;
      }
    }

    // 3. Same external link
    const normalizedLinks = (tweet.links || [])
      .map(normalizeUrl)
      .filter((u) => u && !u.startsWith('x.com/') && !u.startsWith('twitter.com/') && !u.startsWith('zhihu.com/') && !u.startsWith('zhuanlan.zhihu.com/'));

    if (maxSameLink > 0) {
      for (const link of normalizedLinks) {
        const lCount = this.linkCounts.get(link) || 0;
        if (lCount >= maxSameLink) {
          this.linkCounts.set(link, lCount + 1);
          const domain = link.split('/')[0];
          const res = {
            fold: true,
            reason: 'same_link',
            label: `相同链接（${domain}）已出现 ${lCount + 1} 次`,
            topic: domain
          };
          this.decisions.set(tweet.id, res);
          return res;
        }
      }
    }

    // 4. Text similarity against sliding window
    const tokens = tokenize(fullText);
    if (tokens.size >= 4) {
      let bestScore = 0;
      let bestContainment = 0;
      let matchedTweet = null;

      for (const prev of this.seenTweets) {
        const { jaccard, containment } = computeSimilarity(tokens, prev.tokens);
        if (jaccard >= similarityThreshold || containment >= containmentThreshold) {
          const combined = Math.max(jaccard, containment);
          if (combined > Math.max(bestScore, bestContainment)) {
            bestScore = jaccard;
            bestContainment = containment;
            matchedTweet = prev;
          }
        }
      }

      if (matchedTweet) {
        const pct = Math.round(Math.max(bestScore, bestContainment) * 100);
        const res = {
          fold: true,
          reason: 'similar_text',
          label: `与前文内容高度相似（相似度 ${pct}%）`,
          matchedTweetId: matchedTweet.id,
          topic: matchedTweet.topics[0] || ''
        };
        this.decisions.set(tweet.id, res);
        return res;
      }
    }

    // 5. Topic saturation (热点复读机)
    const topics = extractTopics(fullText);
    if (maxPerTopic > 0) {
      for (const topic of topics) {
        const tCount = this.topicCounts.get(topic) || 0;
        if (tCount >= maxPerTopic) {
          this.topicCounts.set(topic, tCount + 1);
          const res = {
            fold: true,
            reason: 'topic_saturation',
            label: `热点话题「${topic}」已连续看过 ${tCount} 条`,
            topic
          };
          this.decisions.set(tweet.id, res);
          return res;
        }
      }
    }

    // Tweet passed all checks -> record it
    if (groupId) {
      this.quoteCounts.set(groupId, (this.quoteCounts.get(groupId) || 0) + 1);
    }
    for (const link of normalizedLinks) {
      this.linkCounts.set(link, (this.linkCounts.get(link) || 0) + 1);
    }
    for (const topic of topics) {
      this.topicCounts.set(topic, (this.topicCounts.get(topic) || 0) + 1);
    }

    this.seenTweets.push({ id: tweet.id, tokens, topics, text: fullText });
    if (this.seenTweets.length > this.maxWindowSize) {
      this.seenTweets.shift();
    }

    const res = { fold: false, reason: 'pass', topics };
    this.decisions.set(tweet.id, res);
    return res;
  }

  getTopicSummary(limit = 5) {
    return [...this.topicCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([topic, count]) => ({ topic, count }));
  }
}
