export const STORAGE_KEYS = {
  SETTINGS: 'unbubble_settings',
  STATS: 'unbubble_stats',
  RSS_CACHE: 'unbubble_rss_cache',
  BOOK_CACHE: 'unbubble_book_cache',
  AI_CACHE: 'unbubble_ai_cache',
  SESSION_STATE: 'unbubble_session_state'
};

export const DEFAULT_RSS_FEEDS = [
  {
    id: 'aeon',
    name: 'Aeon Essays',
    category: '人文与哲学',
    url: 'https://aeon.co/feed.rss',
    enabled: true
  },
  {
    id: 'quanta',
    name: 'Quanta Magazine',
    category: '数学与基础科学',
    url: 'https://api.quantamagazine.org/feed/',
    enabled: true
  },
  {
    id: 'hn-best',
    name: 'Hacker News Best',
    category: '工程与独立思考',
    url: 'https://hnrss.org/best',
    enabled: true
  },
  {
    id: 'sspai',
    name: '少数派',
    category: '数字生活与工具',
    url: 'https://sspai.com/feed',
    enabled: true
  },
  {
    id: 'nature-news',
    name: 'Nature News',
    category: '前沿科研',
    url: 'https://www.nature.com/nature.rss',
    enabled: true
  }
];

export const DEFAULT_LISTS = [
  // 用户可在设置页填入自己精选的 X List URL，例如：
  // { name: '深度科学', url: 'https://x.com/i/lists/...' }
];

export const DEFAULT_SETTINGS = {
  enabled: true,

  // 1. 切断算法投喂
  feedCleaner: {
    blockForYou: true,
    defaultLandingMode: 'following', // 'following' | 'list'
    defaultListUrl: '',
    hideTrending: true,
    hideWhoToFollow: true,
    hideExploreNav: false,
    hidePromoted: true,
    hideEngagementMetrics: false,
    hidePremiumUpsell: true
  },

  // 2. 重复信息去重与折叠
  dedup: {
    enabled: true,
    similarityThreshold: 0.42,
    containmentThreshold: 0.62,
    maxPerTopic: 3,
    maxSameLink: 1,
    mutedKeywords: []
  },

  // 3. 防无限刷（配额 + 渐进降温）
  quota: {
    enabled: true,
    dailyMinutesLimit: 25,
    dailyTweetsLimit: 100,
    sessionTweetsLimit: 35,
    grayscaleStartRatio: 0.7,
    maxGrayscalePercent: 85,
    snoozeMinutes: 5,
    snoozeWaitSeconds: 10,
    focusScheduleEnabled: false,
    focusStart: '09:00',
    focusEnd: '12:00',
    focusWeekdaysOnly: true
  },

  // 4. 破茧侧边栏、深度书单与 RSS
  serendipity: {
    showSidebarPanel: true,
    enableBookRecommendations: true,
    rssFeeds: DEFAULT_RSS_FEEDS,
    curatedLists: DEFAULT_LISTS,
    refreshIntervalMinutes: 120
  },

  // 5. 可选 AI 增强模式
  ai: {
    enabled: false,
    provider: 'openai', // 'openai' | 'gemini' | 'ollama'
    apiKey: '',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    batchSize: 8,
    enableCounterPerspective: true,
    enableBookRecommendations: true
  }
};

export const CATEGORY_RULES = [
  {
    id: 'ai_tech',
    label: 'AI / 科技',
    color: '#3b82f6',
    keywords: [
      'ai', 'llm', 'gpt', 'claude', 'gemini', 'openai', 'anthropic', 'deepseek',
      'agent', 'transformer', 'model', 'coding', 'github', 'startup', 'saas',
      'cursor', 'gpu', 'nvidia', 'chip', 'open source', 'python', 'rust',
      '大模型', '人工智能', '算力', '开源', '编程', '代码', '程序员', '硅谷', '智能体', '提示词'
    ]
  },
  {
    id: 'finance_crypto',
    label: '财经 / 加密',
    color: '#f59e0b',
    keywords: [
      'btc', 'bitcoin', 'eth', 'crypto', 'web3', 'sol', 'stock', 'fed', 'nasdaq',
      'market', 'invest', 'trading', 'bull', 'bear', 'etf', 'ipo', 'valuation',
      '比特币', '加密', '币圈', '股市', '美股', '基金', '通胀', '降息', '宏观', '投资', '融资', '暴涨', '暴跌'
    ]
  },
  {
    id: 'politics_society',
    label: '政治 / 社会',
    color: '#ef4444',
    keywords: [
      'trump', 'biden', 'election', 'government', 'policy', 'war', 'tariff',
      'senate', 'congress', 'geopolitics', 'law', 'court', 'protest', 'immigration',
      '政治', '选举', '关税', '外交', '地缘', '政策', '社会', '争议', '舆论', '制裁', '战争'
    ]
  },
  {
    id: 'science_humanities',
    label: '科学 / 人文',
    color: '#10b981',
    keywords: [
      'science', 'physics', 'biology', 'math', 'philosophy', 'history', 'book',
      'paper', 'research', 'arxiv', 'nature', 'psychology', 'neuroscience', 'evolution',
      '科学', '物理', '生物', '数学', '哲学', '历史', '论文', '研究', '读书', '书评', '心理学', '人类学'
    ]
  },
  {
    id: 'design_life',
    label: '设计 / 生活',
    color: '#8b5cf6',
    keywords: [
      'design', 'ui', 'ux', 'typography', 'architecture', 'travel', 'coffee',
      'fitness', 'health', 'sleep', 'minimalism', 'photography', 'art', 'music',
      '设计', '摄影', '旅行', '咖啡', '健康', '运动', '睡眠', '极简', '艺术', '建筑', '日常', '生活'
    ]
  },
  {
    id: 'entertainment',
    label: '娱乐 / 热点',
    color: '#ec4899',
    keywords: [
      'movie', 'anime', 'game', 'gaming', 'nba', 'football', 'drama', 'celebrity',
      'meme', 'viral', 'netflix', 'spotify',
      '电影', '动漫', '游戏', '八卦', '热搜', '明星', '综艺', '吃瓜', '吐槽', '段子'
    ]
  }
];

export function mergeSettings(saved = {}) {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    feedCleaner: {
      ...DEFAULT_SETTINGS.feedCleaner,
      ...(saved.feedCleaner || {})
    },
    dedup: {
      ...DEFAULT_SETTINGS.dedup,
      ...(saved.dedup || {}),
      mutedKeywords: Array.isArray(saved.dedup?.mutedKeywords)
        ? saved.dedup.mutedKeywords
        : DEFAULT_SETTINGS.dedup.mutedKeywords
    },
    quota: {
      ...DEFAULT_SETTINGS.quota,
      ...(saved.quota || {})
    },
    serendipity: {
      ...DEFAULT_SETTINGS.serendipity,
      ...(saved.serendipity || {}),
      rssFeeds: Array.isArray(saved.serendipity?.rssFeeds)
        ? saved.serendipity.rssFeeds
        : DEFAULT_SETTINGS.serendipity.rssFeeds,
      curatedLists: Array.isArray(saved.serendipity?.curatedLists)
        ? saved.serendipity.curatedLists
        : DEFAULT_SETTINGS.serendipity.curatedLists
    },
    ai: {
      ...DEFAULT_SETTINGS.ai,
      ...(saved.ai || {})
    }
  };
}
