import { getCategoryMeta } from './diet.js';

export const CURATED_BOOKS_BY_CATEGORY = {
  ai_tech: [
    {
      title: '哥德尔、埃舍尔、巴赫：集异璧之大成',
      author: '侯世达 (Douglas Hofstadter)',
      angle: '深挖本质',
      reason: '跳出每日模型跑分焦虑，从形式系统、自指与符号层重新理解“智能”与“意识”的边界。',
      question: '如果智能源于多层符号的递归自指，当前的大语言模型离真正理解世界还差哪一层？'
    },
    {
      title: '技术垄断：文化向技术投降',
      author: '尼尔·波兹曼',
      angle: '破茧跨界',
      reason: '在全网狂热追逐新技术效率时，提供冷静的媒介生态批判视角，看清工具如何重塑人类价值。',
      question: '我们追逐的某项技术进步，究竟在解决真问题，还是在重新定义什么才叫“问题”？'
    },
    {
      title: '芯片战争',
      author: '克里斯·米勒',
      angle: '深挖本质',
      reason: '把零散的算力与半导体新闻串联成七十年产业与地缘演化史，建立长周期视角。',
      question: '当算力成为新的基础能源，技术路线的胜负有多少取决于工程，有多少取决于供应链？'
    },
    {
      title: '心智社会',
      author: '马文·明斯基',
      angle: '深挖本质',
      reason: 'AI 先驱对人类心智结构的经典拆解，帮你理解多智能体协作的思想源头。',
      question: '单个简单模块如何涌现出复杂智能？这与你每天看到的 Agent 叙事有何异同？'
    },
    {
      title: '慢思考：大脑超载时代的思考学',
      author: '特奥·康普诺利',
      angle: '破茧跨界',
      reason: '对抗信息过载与随时在线的碎片焦虑，重新找回深度离线思考的神经机制。',
      question: '你今天刷到的信息中，有多少是真正值得进入长期记忆的？'
    }
  ],
  finance_crypto: [
    {
      title: '非理性繁荣',
      author: '罗伯特·席勒',
      angle: '深挖本质',
      reason: '跳出短期 K 线情绪，用行为经济学与叙事传播剖析资产泡沫反复出现的底层机制。',
      question: '你最近反复刷到的看涨或看空叙事，哪些是事实，哪些只是群体情绪传染？'
    },
    {
      title: '反脆弱：从不确定性中获益',
      author: '纳西姆·塔勒布',
      angle: '深挖本质',
      reason: '用严谨的概率与尾部风险框架替代社交媒体上的暴富神话与宏观预测。',
      question: '与其预测下一次涨跌，你的资产与精力结构能否在意外波动中保持稳健？'
    },
    {
      title: '金钱心理学',
      author: '摩根·豪泽尔',
      angle: '破茧跨界',
      reason: '从人性弱点与长期复利出发，提醒你投资最终拼的不是信息速度，而是情绪克制。',
      question: '频繁刷新行情资讯，是在提高胜率，还是在放大做出糟糕决策的概率？'
    },
    {
      title: '债务危机：我的应对原则',
      author: '瑞·达利欧',
      angle: '深挖本质',
      reason: '通过历史周期模板理解通胀、利率与去杠杆，不再被单条宏观快讯牵着走。',
      question: '如果把时间尺度拉长到 10 年，今天的市场噪音还重要吗？'
    },
    {
      title: '人类简史：从动物到上帝',
      author: '尤瓦尔·赫拉利',
      angle: '破茧跨界',
      reason: '跳出金融账本，从演化与共同想象的宏大尺度重新理解货币、信用与制度。',
      question: '在价格与估值之外，人类社会真正的信任基石是什么？'
    }
  ],
  politics_society: [
    {
      title: '乌合之众：大众心理研究',
      author: '古斯塔夫·勒庞',
      angle: '深挖本质',
      reason: '在情绪极化的公共讨论里保持清醒，识别口号、标签与群体极化如何消解独立判断。',
      question: '刚刚让你感到愤怒或认同的观点，换一个对立立场看是否也存在合理前提？'
    },
    {
      title: '公正：该如何做是好？',
      author: '迈克尔·桑德尔',
      angle: '破茧跨界',
      reason: '用哲学思辨代替站队互骂，训练从功利、自由与德性多维度审视公共议题。',
      question: '在复杂社会议题中，两种相互冲突的正义原则该如何权衡？'
    },
    {
      title: '枪炮、病菌与钢铁',
      author: '贾雷德·戴蒙德',
      angle: '破茧跨界',
      reason: '将视角从每日新闻拉升到地理、生态与文明演化的万年尺度，消解短期宿命论。',
      question: '眼前的地缘摩擦背后，有哪些深层的地理与资源结构因素？'
    },
    {
      title: '事实：用数据思考，避免情绪化决策',
      author: '汉斯·罗斯林',
      angle: '破茧跨界',
      reason: '纠偏社交媒体天然放大的灾难感与二元对立本能，用长期数据重新校准世界观。',
      question: '你看到的极端个案，究竟代表整体趋势，还是算法偏好的戏剧性样本？'
    }
  ],
  science_humanities: [
    {
      title: '科学革命的结构',
      author: '托马斯·库恩',
      angle: '深挖本质',
      reason: '理解“范式转移”如何发生，帮助你区分常规进展与真正颠覆认知的突破。',
      question: '当前领域里被普遍接受的前提假设，有哪些其实只是尚未被打破的旧范式？'
    },
    {
      title: '思考，快与慢',
      author: '丹尼尔·卡尼曼',
      angle: '深挖本质',
      reason: '系统盘点人类认知偏差，让你在日常阅读中敏锐察觉“系统 1”的直觉陷阱。',
      question: '今天快速划过的观点里，有多少是因为熟悉感而被误当成了真理？'
    },
    {
      title: '自私的基因',
      author: '理查德·道金斯',
      angle: '破茧跨界',
      reason: '以极佳的科学写作切换观察尺度，从基因与“模因”视角重新看待信息传播。',
      question: '如果观念像基因一样争夺宿主注意力，哪些热门观点只是“擅长传播”而非“正确”？'
    },
    {
      title: '万物简史',
      author: '比尔·布莱森',
      angle: '破茧跨界',
      reason: '跨物理、地质与生命科学的全景式阅读，用好奇心和敬畏感稀释日常信息疲劳。',
      question: '在所有人类知识边疆中，你有多久没有接触一个完全陌生的学科了？'
    }
  ],
  design_life: [
    {
      title: '设计心理学',
      author: '唐·诺曼',
      angle: '深挖本质',
      reason: '回归以人为本的交互本质，区分真正好用的设计与炫技式视觉噪音。',
      question: '你每天使用的信息产品，是顺应了你的目标，还是在利用你的注意力弱点？'
    },
    {
      title: '数字极简主义',
      author: '卡尔·纽波特',
      angle: '破茧跨界',
      reason: '提供可落地的数字断舍离哲学，帮你重新夺回对时间与精神空间的掌控权。',
      question: '如果减少 80% 的碎片浏览，你会把多出来的时间投入到哪件高价值的事？'
    },
    {
      title: '心流：最优体验心理学',
      author: '米哈里·契克森米哈赖',
      angle: '深挖本质',
      reason: '解释为什么被动刷信息流总带来空虚，而主动专注创造才能带来持久愉悦。',
      question: '上一次让你忘记时间、全情投入的活动是什么？'
    },
    {
      title: '瓦尔登湖',
      author: '亨利·戴维·梭罗',
      angle: '破茧跨界',
      reason: '用极其缓慢、澄澈的文字对抗现代消费与信息噪音，重新审视什么是必要的生活。',
      question: '在所有被推荐的“新奇事物”之外，你真正需要的其实有多少？'
    }
  ],
  entertainment: [
    {
      title: '娱乐至死',
      author: '尼尔·波兹曼',
      angle: '破茧跨界',
      reason: '经典媒介批判著作，帮你看清严肃议题如何被碎片化、情绪化和娱乐化吞噬。',
      question: '当所有讨论都变成了梗和段子，我们还剩下多少耐心去理解复杂真相？'
    },
    {
      title: '故事：材质、结构、风格和银幕剧作的原理',
      author: '罗伯特·麦基',
      angle: '深挖本质',
      reason: '把对影视与热点故事的消费兴趣，转化为对叙事结构与人性冲突的深度洞察。',
      question: '一个让人欲罢不能的热点事件，背后套用了怎样的经典戏剧冲突模型？'
    },
    {
      title: '上瘾：让用户养成使用习惯的四大产品逻辑',
      author: '尼尔·埃亚尔',
      angle: '破茧跨界',
      reason: '看懂信息流如何用“多变酬赏”钩住大脑，当你看清魔术原理时就不再轻易中招。',
      question: '刚刚你忍不住往下滑的那一下，是在找具体信息，还是在等待下一次随机刺激？'
    }
  ],
  other: [
    {
      title: '如何阅读一本书',
      author: '莫提默·艾德勒 / 查尔斯·范多伦',
      angle: '深挖本质',
      reason: '建立检视阅读、分析阅读与主题阅读的完整方法论，把被动吸收变成主动对话。',
      question: '比起每天看 100 条碎片观点，完整精读一本好书会给你带来怎样的复利？'
    },
    {
      title: '原则',
      author: '瑞·达利欧',
      angle: '深挖本质',
      reason: '练习把零散经验抽象成可检验、可迭代的个人决策系统。',
      question: '最近反复出现的问题背后，有没有一条可以一劳永逸的底层原则？'
    },
    {
      title: '失控：全人类的最终命运和结局',
      author: '凯文·凯利',
      angle: '破茧跨界',
      reason: '跨越生物、网络与复杂系统的思想盛宴，训练从整体涌现的视角看世界。',
      question: '如果用“复杂系统”的眼光看日常热点，哪些现象其实是必然涌现的结果？'
    }
  ]
};

/**
 * Summarizes user's recent 7-day reading profile across X & Zhihu to drive book recommendations.
 */
export function buildReadingProfile(allStats = {}, todayStats = null) {
  const categoryTotals = {};
  const topicTotals = {};

  const dayKeys = Object.keys(allStats || {}).sort().slice(-7);
  for (const key of dayKeys) {
    const day = allStats[key];
    if (!day) continue;
    for (const [cat, cnt] of Object.entries(day.categories || {})) {
      categoryTotals[cat] = (categoryTotals[cat] || 0) + cnt;
    }
    for (const [topic, cnt] of Object.entries(day.topTopics || {})) {
      topicTotals[topic] = (topicTotals[topic] || 0) + cnt;
    }
  }

  // Fallback to todayStats if allStats is empty
  if (Object.keys(categoryTotals).length === 0 && todayStats) {
    for (const [cat, cnt] of Object.entries(todayStats.categories || {})) {
      categoryTotals[cat] = (categoryTotals[cat] || 0) + cnt;
    }
    for (const [topic, cnt] of Object.entries(todayStats.topTopics || {})) {
      topicTotals[topic] = (topicTotals[topic] || 0) + cnt;
    }
  }

  const totalItems = Object.values(categoryTotals).reduce((s, n) => s + n, 0);
  const rankedCategories = Object.entries(categoryTotals)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => ({
      ...getCategoryMeta(id),
      count,
      percent: totalItems > 0 ? Math.round((count / totalItems) * 100) : 0
    }));

  // Prefer a concrete category over 'other' if a concrete one has meaningful share
  const dominant =
    rankedCategories.find((c) => c.id !== 'other' && c.count >= 2) ||
    rankedCategories[0] ||
    { ...getCategoryMeta('other'), count: 0, percent: 0 };

  const topTopics = Object.entries(topicTotals)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([topic, count]) => ({ topic, count }));

  return {
    totalItems,
    dominant,
    rankedCategories,
    topTopics,
    isConcentrated: totalItems >= 4 && dominant.percent >= 40
  };
}

/**
 * Selects local curated books for the user's dominant category with deterministic rotation.
 */
export function selectLocalBooks(profile, count = 2, seed = 0) {
  const catId = profile?.dominant?.id || 'other';
  const primaryPool = CURATED_BOOKS_BY_CATEGORY[catId] || CURATED_BOOKS_BY_CATEGORY.other;
  const fallbackPool = CURATED_BOOKS_BY_CATEGORY.other;
  const pool = primaryPool.length >= count ? primaryPool : [...primaryPool, ...fallbackPool];

  const picked = [];
  const seen = new Set();
  for (let i = 0; i < pool.length && picked.length < count; i++) {
    const book = pool[(i + seed) % pool.length];
    if (!seen.has(book.title)) {
      seen.add(book.title);
      picked.push(book);
    }
  }
  return picked;
}

export function buildBookSearchUrl(book) {
  const q = [book?.title, book?.author].filter(Boolean).join(' ');
  return `https://search.douban.com/book/subject_search?search_text=${encodeURIComponent(q)}`;
}
