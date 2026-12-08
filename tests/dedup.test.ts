import assert from 'node:assert/strict';
import test from 'node:test';
import { deduplicateItems, normalizeTitle, normalizeUrl } from '../src/pipeline/dedup.ts';
import type { RawItem } from '../src/types.ts';

test('normalizeUrl strips tracking params and trailing slash', () => {
  const input = 'https://example.com/post/ai-free/?utm_source=twitter&utm_medium=social&ref=hn#top';
  assert.equal(normalizeUrl(input), 'https://example.com/post/ai-free');
});

test('deduplicateItems filters seen URLs and near-duplicate titles', () => {
  const now = new Date('2026-12-08T00:00:00Z');
  const seenStore = {
    entries: [
      {
        url: 'https://example.com/old-deal',
        titleNorm: normalizeTitle('Free 100 API credits for new AI platform'),
        seenAt: '2026-12-07T09:00:00Z',
      },
    ],
  };

  const items: RawItem[] = [
    {
      id: '1',
      title: 'Free 100 API credits for new AI platform',
      url: 'https://example.com/old-deal?utm_source=rss',
      source: 'Reddit',
      snippet: 'deal',
      publishedAt: now.toISOString(),
      engagementScore: 50,
      weight: 1,
    },
    {
      id: '2',
      title: 'Free 100 API credits for new AI platform!',
      url: 'https://mirror.example.com/same-deal',
      source: 'HN',
      snippet: 'mirror',
      publishedAt: now.toISOString(),
      engagementScore: 60,
      weight: 1,
    },
    {
      id: '3',
      title: 'New Vision-Language Reasoning Paper on arXiv',
      url: 'https://arxiv.org/abs/2612.01234',
      source: 'arXiv cs.CV',
      snippet: 'paper',
      publishedAt: now.toISOString(),
      engagementScore: 80,
      weight: 1.2,
    },
  ];

  const fresh = deduplicateItems(items, seenStore, now);
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].id, '3');
});
