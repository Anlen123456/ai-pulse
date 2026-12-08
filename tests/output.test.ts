import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRssXml } from '../src/output/archive.ts';
import { renderDigestEmailHtml } from '../src/output/emailTemplate.ts';
import { fallbackSummarize, inferCategory, parseLlmDigestResponse } from '../src/pipeline/summarizer.ts';
import type { EditionData, RawItem } from '../src/types.ts';

const keywords = {
  dealKeywords: ['free', 'credits', '免费'],
  paperKeywords: ['multimodal', 'vision', 'arxiv'],
  toolKeywords: ['release', 'gemini'],
  tipKeywords: ['workflow', 'guide'],
  excludeKeywords: ['hiring'],
};

const sampleCandidates: RawItem[] = [
  {
    id: 'deal1',
    title: 'Free 50 USD API credits for developers',
    url: 'https://example.com/free-credits',
    source: 'r/artificial',
    hintCategory: 'deals',
    snippet: 'New free tier and credits promo for AI devs.',
    publishedAt: '2026-12-07T10:00:00Z',
    engagementScore: 120,
    weight: 1.2,
  },
  {
    id: 'paper1',
    title: 'Unified Multimodal Vision Transformer',
    url: 'https://arxiv.org/abs/2612.09999',
    source: 'arXiv cs.CV',
    hintCategory: 'papers',
    snippet: 'New vision architecture achieving SOTA on multimodal reasoning.',
    publishedAt: '2026-12-07T08:00:00Z',
    engagementScore: 90,
    weight: 1.3,
    extra: { codeUrl: 'https://github.com/example/umvt' },
  },
];

test('parseLlmDigestResponse parses fenced JSON and maps candidate URLs safely', () => {
  const raw = `\`\`\`json
  {
    "leadSummary": "今日重点关注 50 美元免费 API 额度与最新多模态视觉论文。",
    "items": [
      {
        "id": "deal1",
        "category": "deals",
        "title": "某 AI 平台赠送 50 美元免费 API 额度",
        "summary": "面向开发者开放限时免费试用额度。",
        "actionNote": "注册后直接领取，限时活动",
        "isHotDeal": true,
        "score": 9
      },
      {
        "id": "paper1",
        "category": "papers",
        "title": "统一多模态视觉 Transformer 新架构",
        "summary": "在多模态推理评测集取得 SOTA。",
        "actionNote": "核心 Idea：统一视觉编码与推理Token流",
        "isHotDeal": false,
        "score": 8
      }
    ]
  }
  \`\`\``;

  const res = parseLlmDigestResponse(raw, sampleCandidates);
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].isHotDeal, true);
  assert.equal(res.items[1].codeUrl, 'https://github.com/example/umvt');
});

test('fallbackSummarize works offline without LLM key', () => {
  const res = fallbackSummarize(sampleCandidates, keywords, 10);
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].category, 'deals');
});

test('inferCategory does not misclassify "Promotion" as "promo" deal', () => {
  const nonDeal: RawItem = {
    id: 'n1',
    title: 'Bronze Prize in Seoul',
    url: 'https://dev.to/example',
    source: 'Dev.to AI',
    hintCategory: 'tips',
    snippet: 'Received a Korea Invention Promotion Association certificate.',
    publishedAt: '2026-12-07T10:00:00Z',
    engagementScore: 40,
    weight: 1,
  };
  assert.equal(inferCategory(nonDeal, keywords), 'tips');
});

test('renderDigestEmailHtml and buildRssXml escape content and include all sections', () => {
  const edition: EditionData = {
    id: '2026-12-07-pm',
    date: '2026-12-07',
    slot: 'pm',
    slotLabel: '晚报',
    generatedAt: '2026-12-07T09:00:00Z',
    leadSummary: '测试 <script> 转义与双端输出',
    stats: {
      scannedCount: 40,
      selectedCount: 2,
      byCategory: { deals: 1, tools: 0, papers: 1, opensource: 0, tips: 0 },
    },
    items: fallbackSummarize(sampleCandidates, keywords, 10).items,
  };

  const html = renderDigestEmailHtml(edition, 'https://example.github.io/ai-pulse', 'AI Pulse');
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /AI 羊毛与限时福利/);
  assert.match(html, /前沿论文与 CV\/大模型 Idea/);

  const rss = buildRssXml([edition], 'https://example.github.io/ai-pulse', 'AI Pulse');
  assert.match(rss, /<rss version="2.0">/);
  assert.match(rss, /2026-12-07 晚报/);
});
