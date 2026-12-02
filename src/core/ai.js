// Unified LLM client supporting OpenAI-compatible APIs, Google Gemini API, and local Ollama.

function extractJsonBlock(rawText) {
  if (!rawText) throw new Error('Empty AI response');
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Failed to parse JSON from AI response');
  }
}

async function callOpenAiCompatible(aiConfig, systemPrompt, userPrompt) {
  const baseUrl = (aiConfig.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (aiConfig.apiKey) {
    headers.Authorization = `Bearer ${aiConfig.apiKey}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: aiConfig.model || 'gpt-4o-mini',
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI API HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

async function callGemini(aiConfig, systemPrompt, userPrompt) {
  const model = aiConfig.model || 'gemini-2.0-flash';
  const apiKey = aiConfig.apiKey;
  if (!apiKey) throw new Error('Gemini API Key is required');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

async function callOllama(aiConfig, systemPrompt, userPrompt) {
  const baseUrl = (aiConfig.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/api/chat`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: aiConfig.model || 'qwen2.5:7b',
      stream: false,
      format: 'json',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Ollama API HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  return data?.message?.content || '';
}

export async function callLlmJson(aiConfig, systemPrompt, userPrompt) {
  if (!aiConfig?.enabled) {
    throw new Error('AI mode is disabled');
  }
  let raw = '';
  if (aiConfig.provider === 'gemini') {
    raw = await callGemini(aiConfig, systemPrompt, userPrompt);
  } else if (aiConfig.provider === 'ollama') {
    raw = await callOllama(aiConfig, systemPrompt, userPrompt);
  } else {
    raw = await callOpenAiCompatible(aiConfig, systemPrompt, userPrompt);
  }
  return extractJsonBlock(raw);
}

/**
 * Analyzes a batch of tweets for semantic duplicates, echo-chamber mood, and counter-perspectives.
 */
export async function analyzeTweetBatch(aiConfig, tweets = []) {
  if (!tweets.length) return { duplicates: [], insight: null };

  const systemPrompt = [
    '你是一个帮助用户打破社交网络信息茧房的理性助手。',
    '你会收到一批用户在 X (Twitter) 上刚刷到的推文列表（包含 id 和简短文本）。',
    '请严格返回 JSON，不要输出多余说明，格式如下：',
    '{',
    '  "duplicates": [{"id": "重复推文id", "duplicateOf": "较早出现的同主题推文id", "topic": "2-8字话题标签", "reason": "简短原因"}],',
    '  "echoAlert": "如果这批推文明显集中在同一热点或单一情绪，给出一句客观提醒；否则返回空字符串",',
    '  "counterPerspective": "针对当前最集中的观点，给出1句温和的反方视角或常被忽略的盲区（40字以内）；如果话题很分散则返回空字符串"',
    '}'
  ].join('\n');

  const compactList = tweets.map((t) => ({
    id: t.id,
    author: t.author || '',
    text: (t.text || '').slice(0, 260)
  }));

  const userPrompt = `推文列表：\n${JSON.stringify(compactList)}`;
  const parsed = await callLlmJson(aiConfig, systemPrompt, userPrompt);

  return {
    duplicates: Array.isArray(parsed.duplicates) ? parsed.duplicates : [],
    echoAlert: typeof parsed.echoAlert === 'string' ? parsed.echoAlert.trim() : '',
    counterPerspective: typeof parsed.counterPerspective === 'string' ? parsed.counterPerspective.trim() : ''
  };
}

/**
 * Summarizes a list of folded repetitive tweets into 2-3 calm, objective bullet points.
 */
export async function summarizeFoldedTweets(aiConfig, tweets = []) {
  const systemPrompt = [
    '你是一个客观中立的信息降噪助手。请将多条相似或复读的 X 推文浓缩为不超过3条事实要点，并补充1句可能的反方视角或局限性。',
    '严格返回 JSON：{"bullets": ["要点1", "要点2"], "blindSpot": "盲区或反方视角"}'
  ].join('\n');

  const userPrompt = JSON.stringify(tweets.map((t) => (t.text || '').slice(0, 280)));
  const parsed = await callLlmJson(aiConfig, systemPrompt, userPrompt);
  return {
    bullets: Array.isArray(parsed.bullets) ? parsed.bullets.slice(0, 3) : [],
    blindSpot: typeof parsed.blindSpot === 'string' ? parsed.blindSpot : ''
  };
}

/**
 * Recommends 3 real, rigorous books tailored to the user's dominant browsing category & topics,
 * combining "deepen essence" and "cross-bubble / counter-perspective" angles.
 */
export async function recommendBooksWithAi(aiConfig, profile, excludeTitles = []) {
  const systemPrompt = [
    '你是一位博学、严谨的深度阅读顾问，帮助用户从碎片化社交信息流转向系统性的书籍深度思考。',
    '根据用户近期最常浏览的内容领域与高频话题，推荐 3 本真实存在、口碑公认的经典或高水准书籍（绝对不要编造不存在的书名或作者）：',
    '- 至少 1 本属于「深挖本质」：帮助用户把常看的碎片热点升维为底层原理、历史脉络或系统框架；',
    '- 至少 1 本属于「破茧跨界」：提供反向批判视角或跨学科思维，打破单一信息茧房。',
    '严格返回 JSON，不要输出额外说明，格式如下：',
    '{',
    '  "summary": "一句话点出用户近期的信息消费偏好与阅读建议（35字以内）",',
    '  "books": [',
    '    {',
    '      "title": "书名（不带书名号）",',
    '      "author": "作者名",',
    '      "angle": "深挖本质 或 破茧跨界",',
    '      "reason": "为什么结合用户近期关注点推荐这本书（45字以内）",',
    '      "question": "给用户的一句深度思考问题（35字以内）"',
    '    }',
    '  ]',
    '}'
  ].join('\n');

  const payload = {
    dominantCategory: profile?.dominant?.label || '综合',
    dominantPercent: profile?.dominant?.percent || 0,
    categoryBreakdown: (profile?.rankedCategories || []).slice(0, 5).map((c) => `${c.label}:${c.percent}%`),
    topTopics: (profile?.topTopics || []).slice(0, 8).map((t) => t.topic),
    excludeTitles: excludeTitles.slice(0, 12)
  };

  const userPrompt = `用户近期信息消费画像：\n${JSON.stringify(payload, null, 2)}`;
  const parsed = await callLlmJson(aiConfig, systemPrompt, userPrompt);

  const books = Array.isArray(parsed.books)
    ? parsed.books
        .filter((b) => b && typeof b.title === 'string' && b.title.trim())
        .slice(0, 3)
        .map((b) => ({
          title: b.title.replace(/[《》]/g, '').trim(),
          author: String(b.author || '').trim(),
          angle: b.angle === '破茧跨界' ? '破茧跨界' : '深挖本质',
          reason: String(b.reason || '').trim(),
          question: String(b.question || '').trim()
        }))
    : [];

  return {
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
    books
  };
}
