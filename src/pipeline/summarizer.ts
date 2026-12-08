import { z } from 'zod';
import type { KeywordsConfig, RuntimeConfig } from '../config.ts';
import type { CategoryId, DigestItem, RawItem } from '../types.ts';

const LlmItemSchema = z.object({
  id: z.string(),
  category: z.enum(['tools', 'deals', 'papers', 'opensource', 'tips']),
  title: z.string().min(2),
  summary: z.string().min(4),
  actionNote: z.string().optional().default(''),
  isHotDeal: z.boolean().optional().default(false),
  score: z.number().min(1).max(10).optional().default(7),
});

const LlmResponseSchema = z.object({
  leadSummary: z.string().min(4),
  items: z.array(LlmItemSchema).min(1),
});

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(textLower: string, keyword: string): boolean {
  const kw = keyword.toLowerCase().trim();
  if (!kw) return false;
  // Use word boundaries for pure ASCII keywords so "promo" doesn't match "promotion"
  if (/^[a-z0-9\s-]+$/i.test(kw)) {
    const pattern = new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i');
    return pattern.test(textLower);
  }
  return textLower.includes(kw);
}

function countMatches(text: string, words: string[]): number {
  const lower = text.toLowerCase();
  let count = 0;
  for (const w of words) {
    if (matchesKeyword(lower, w)) count++;
  }
  return count;
}

export function inferCategory(item: RawItem, keywords: KeywordsConfig): CategoryId {
  const text = `${item.title} ${item.snippet}`;
  const lower = text.toLowerCase();
  const dealHits = countMatches(text, keywords.dealKeywords);
  const strongDealSignal =
    /\b(free credits?|free tier|free trial|promo code|discount|coupon|giveaway|waitlist)\b|额度|白嫖|羊毛|内测|限时免费/.test(
      lower
    );

  if (item.hintCategory === 'deals') return 'deals';
  if (item.hintCategory === 'opensource' && !strongDealSignal) return 'opensource';
  if (strongDealSignal || (dealHits >= 2 && !/\bfree and open source\b/.test(lower))) {
    return 'deals';
  }
  if (item.hintCategory) return item.hintCategory;
  if (countMatches(text, keywords.paperKeywords) >= 2) return 'papers';
  if (countMatches(text, keywords.tipKeywords) >= 1) return 'tips';
  if (item.url.includes('github.com')) return 'opensource';
  return 'tools';
}

export function scoreCandidate(item: RawItem, keywords: KeywordsConfig): number {
  const text = `${item.title} ${item.snippet}`;
  const dealBoost = countMatches(text, keywords.dealKeywords) * 28;
  const paperBoost = countMatches(text, keywords.paperKeywords) * 10;
  const ageHours = Math.max(0, (Date.now() - Date.parse(item.publishedAt || '')) / 3_600_000 || 12);
  const freshness = Math.max(0, 48 - ageHours) * 0.8;
  return (item.engagementScore + dealBoost + paperBoost + freshness) * item.weight;
}

export function selectCandidates(
  items: RawItem[],
  keywords: KeywordsConfig,
  maxTotal = 32
): RawItem[] {
  const scored = items.map((item) => ({
    item,
    cat: inferCategory(item, keywords),
    rank: scoreCandidate(item, keywords),
  }));

  scored.sort((a, b) => b.rank - a.rank);

  // Ensure balanced coverage across all 5 categories
  const buckets: Record<CategoryId, typeof scored> = {
    deals: [],
    tools: [],
    papers: [],
    opensource: [],
    tips: [],
  };
  for (const entry of scored) {
    buckets[entry.cat].push(entry);
  }

  const picked = new Map<string, RawItem>();
  const quotas: Record<CategoryId, number> = {
    deals: 6,
    tools: 8,
    papers: 8,
    opensource: 6,
    tips: 4,
  };

  (Object.keys(quotas) as CategoryId[]).forEach((cat) => {
    for (const entry of buckets[cat].slice(0, quotas[cat])) {
      picked.set(entry.item.id, entry.item);
    }
  });

  for (const entry of scored) {
    if (picked.size >= maxTotal) break;
    picked.set(entry.item.id, entry.item);
  }

  return [...picked.values()].slice(0, maxTotal);
}

export function parseLlmDigestResponse(
  rawText: string,
  candidates: RawItem[]
): { leadSummary: string; items: DigestItem[] } {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const jsonStart = cleaned.indexOf('{');
  const jsonEnd = cleaned.lastIndexOf('}');
  const jsonSlice = jsonStart >= 0 && jsonEnd > jsonStart ? cleaned.slice(jsonStart, jsonEnd + 1) : cleaned;

  const parsed = LlmResponseSchema.parse(JSON.parse(jsonSlice));
  const candidateMap = new Map(candidates.map((c) => [c.id, c]));

  const items: DigestItem[] = [];
  const usedIds = new Set<string>();

  for (const entry of parsed.items) {
    const src = candidateMap.get(entry.id);
    if (!src || usedIds.has(src.id)) continue;
    usedIds.add(src.id);
    items.push({
      id: src.id,
      title: entry.title.trim(),
      originalTitle: src.title,
      url: src.url,
      source: src.source,
      category: entry.category,
      summary: entry.summary.trim(),
      actionNote: entry.actionNote?.trim() || undefined,
      codeUrl: src.extra?.codeUrl,
      isHotDeal: entry.category === 'deals' ? entry.isHotDeal : false,
      score: Math.round(entry.score),
      publishedAt: src.publishedAt,
    });
  }

  if (items.length === 0) {
    throw new Error('LLM returned zero valid candidate IDs');
  }

  return {
    leadSummary: parsed.leadSummary.trim(),
    items,
  };
}

export function fallbackSummarize(
  candidates: RawItem[],
  keywords: KeywordsConfig,
  maxItems = 20,
  fallbackReason = '未配置 LLM_API_KEY'
): { leadSummary: string; items: DigestItem[] } {
  const sorted = [...candidates].sort((a, b) => scoreCandidate(b, keywords) - scoreCandidate(a, keywords));

  const buckets: Record<CategoryId, RawItem[]> = {
    deals: [],
    tools: [],
    papers: [],
    opensource: [],
    tips: [],
  };
  for (const item of sorted) {
    buckets[inferCategory(item, keywords)].push(item);
  }

  const picked: RawItem[] = [];
  const seen = new Set<string>();
  const quotas: Record<CategoryId, number> = {
    deals: 4,
    tools: 5,
    papers: 5,
    opensource: 4,
    tips: 3,
  };

  (Object.keys(quotas) as CategoryId[]).forEach((cat) => {
    for (const item of buckets[cat].slice(0, quotas[cat])) {
      if (picked.length < maxItems && !seen.has(item.id)) {
        seen.add(item.id);
        picked.push(item);
      }
    }
  });

  for (const item of sorted) {
    if (picked.length >= maxItems) break;
    if (!seen.has(item.id)) {
      seen.add(item.id);
      picked.push(item);
    }
  }

  const items: DigestItem[] = picked.map((src, idx) => {
    const category = inferCategory(src, keywords);
    const isHotDeal =
      category === 'deals' && countMatches(`${src.title} ${src.snippet}`, keywords.dealKeywords) >= 2;
    const fallbackNote =
      category === 'deals'
        ? '建议尽快查看原文确认免费额度/试用条件'
        : category === 'papers'
        ? '前沿研究论文，点击原文查看方法细节与实验结果'
        : undefined;

    const hasCjk = /[\u4e00-\u9fa5]/.test(src.snippet);
    const cleanSnippet = (src.snippet || '').slice(0, 200);
    const chineseSummary = hasCjk
      ? cleanSnippet
      : `【${fallbackReason}】来源 ${src.source}，原文摘要：${cleanSnippet || '点击阅读原文查看详情。'}`;

    return {
      id: src.id,
      title: src.title,
      originalTitle: src.title,
      url: src.url,
      source: src.source,
      category,
      summary: chineseSummary,
      actionNote: fallbackNote,
      codeUrl: src.extra?.codeUrl,
      isHotDeal,
      score: Math.max(6, 10 - Math.floor(idx / 3)),
      publishedAt: src.publishedAt,
    };
  });

  const dealCount = items.filter((i) => i.category === 'deals').length;
  const paperCount = items.filter((i) => i.category === 'papers').length;
  const leadSummary = `本期共收录 ${items.length} 条精选 AI 资讯，包含 ${dealCount} 条潜在羊毛/福利线索与 ${paperCount} 篇大模型/计算机视觉前沿论文（规则精选模式）。`;

  return { leadSummary, items };
}

export async function summarizeItems(
  candidates: RawItem[],
  keywords: KeywordsConfig,
  runtime: RuntimeConfig,
  maxItems = 20
): Promise<{ leadSummary: string; items: DigestItem[]; usedLlm: boolean; warning?: string }> {
  if (candidates.length === 0) {
    return {
      leadSummary: '本时段暂无满足条件的新增 AI 资讯，稍后再来看看吧。',
      items: [],
      usedLlm: false,
    };
  }

  if (!runtime.llmApiKey) {
    return {
      ...fallbackSummarize(candidates, keywords, maxItems, '未配置 LLM_API_KEY'),
      usedLlm: false,
      warning: '未检测到 LLM_API_KEY，已自动使用本地规则精选模式。',
    };
  }

  const compactCandidates = candidates.slice(0, 30).map((c) => ({
    id: c.id,
    title: c.title,
    source: c.source,
    hintCategory: inferCategory(c, keywords),
    snippet: c.snippet.slice(0, 160),
    engagement: Math.round(c.engagementScore),
    hasCode: Boolean(c.extra?.codeUrl),
  }));

  const systemPrompt = [
    '你是一位资深 AI 技术情报主编，兼顾实战开发、AI 羊毛福利挖掘以及大模型/计算机视觉（CV）前沿科研追踪。',
    '请从候选条目中挑选出最有价值的 14 到 22 条，输出严格合法的 JSON（不要输出 Markdown 代码块以外的解释）。',
    '分类只能取以下 5 个值之一：',
    '- "deals": AI 羊毛与限时福利（免费 API 额度、模型限时免费用、内测邀请、开源平替、教育/开发者优惠）',
    '- "tools": 最新 AI 工具、Agent 产品、重磅大模型发布与核心功能更新',
    '- "papers": 大模型、AI 与计算机视觉（CV）前沿论文 Idea 与研究新闻',
    '- "opensource": GitHub 热门开源 AI/CV 项目与实用插件',
    '- "tips": 实战技巧、Prompt 工程与高效工作流',
    '要求：',
    '1. 所有 title、summary、actionNote 必须全部使用流畅自然的简体中文进行总结（禁止直接大段照搬英文原文，专有名词可保留英文原名并附中文解释）。',
    '2. 每条 summary 必须用 2-3 句中文讲清「发布/更新了什么核心功能、关键指标或亮点、对开发者/用户的实际价值」。',
    '3. 若是 "deals"，请在 actionNote 写出领取方式/门槛/是否限时，并合理设置 isHotDeal=true。',
    '4. 若是 "papers"，请在 summary 用中文简述研究问题与实验结论，并在 actionNote 用 1 句中文提炼「核心 Idea / 方法创新点」。',
    '5. 必须严格沿用候选列表中的 id，不得编造 id 或 URL。',
    '6. 输出 JSON 结构：{"leadSummary": "一句40-80字中文导读", "items": [{"id": "...", "category": "...", "title": "...", "summary": "...", "actionNote": "...", "isHotDeal": false, "score": 8}]}',
  ].join('\n');

  try {
    const endpoint = `${runtime.llmBaseUrl}/chat/completions`;
    const isGemini =
      runtime.llmProvider === 'gemini' || runtime.llmBaseUrl.includes('generativelanguage.googleapis.com');
    const candidateModels = isGemini
      ? [
          ...new Set([
            runtime.llmModel,
            'gemini-3.5-flash-lite',
            'gemini-3.6-flash',
            'gemini-3.5-flash',
            'gemma-4-31b-it',
            'gemini-flash-latest',
            'gemini-3.7-flash',
          ]),
        ]
      : [runtime.llmModel];

    let payload: { choices?: Array<{ message?: { content?: string } }> } | null = null;
    let lastError = '';

    outer: for (const modelName of candidateModels) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        console.log(`[Summarize] 调用模型 ${modelName} (第 ${attempt} 次)...`);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 35_000);
        let res: Response;
        try {
          res = await fetch(endpoint, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${runtime.llmApiKey}`,
            },
            body: JSON.stringify({
              model: modelName,
              temperature: 0.3,
              ...(modelName.startsWith('gemma-') ? {} : { response_format: { type: 'json_object' } }),
              messages: [
                { role: 'system', content: systemPrompt },
                {
                  role: 'user',
                  content: `候选资讯共 ${compactCandidates.length} 条：\n${JSON.stringify(compactCandidates)}`,
                },
              ],
            }),
          });
        } catch (fetchErr: unknown) {
          clearTimeout(timer);
          lastError = `[${modelName}] ${fetchErr instanceof Error ? fetchErr.message : String(fetchErr)}`;
          break;
        }
        clearTimeout(timer);

        if (res.ok) {
          payload = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          break outer;
        }

        const errText = await res.text();
        lastError = `[${modelName}] LLM HTTP ${res.status}: ${errText.slice(0, 180)}`;
        console.warn(`[Summarize] ${modelName} 返回 HTTP ${res.status}`);
        if (res.status === 404) {
          break;
        }
        if (res.status === 503 && attempt < 2) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        if (res.status === 429 || res.status === 503) {
          // Quota/rate-limit or temporary overload: move on to next fallback model
          break;
        }
        throw new Error(lastError);
      }
    }

    if (!payload) throw new Error(lastError || 'Empty LLM payload');
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new Error('Empty LLM response content');

    const result = parseLlmDigestResponse(content, candidates);
    return {
      ...result,
      items: result.items.slice(0, maxItems),
      usedLlm: true,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ...fallbackSummarize(candidates, keywords, maxItems, '大模型接口临时异常'),
      usedLlm: false,
      warning: `LLM 调用失败（${msg}），已自动降级为本地规则精选模式。`,
    };
  }
}
