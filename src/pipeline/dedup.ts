import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { RawItem } from '../types.ts';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'ref',
  'source',
  'fbclid',
  'gclid',
]);

export interface SeenEntry {
  url: string;
  titleNorm: string;
  seenAt: string;
}

export interface SeenStore {
  entries: SeenEntry[];
}

export function normalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    for (const key of [...parsed.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.hash = '';
    let normalized = parsed.toString();
    if (normalized.endsWith('/') && parsed.pathname !== '/') {
      normalized = normalized.slice(0, -1);
    }
    return normalized;
  } catch {
    return rawUrl.trim();
  }
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, ' ')
    .trim();
}

export function hashId(input: string): string {
  return crypto.createHash('sha1').update(input).digest('hex').slice(0, 12);
}

function jaccardSimilarity(a: string, b: string): number {
  const setA = new Set(a.split(/\s+/).filter((t) => t.length > 1));
  const setB = new Set(b.split(/\s+/).filter((t) => t.length > 1));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function loadSeenStore(seenFilePath: string): SeenStore {
  if (!fs.existsSync(seenFilePath)) {
    return { entries: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(seenFilePath, 'utf8')) as SeenStore;
    return Array.isArray(parsed.entries) ? parsed : { entries: [] };
  } catch {
    return { entries: [] };
  }
}

export function deduplicateItems(
  items: RawItem[],
  seenStore: SeenStore,
  now = new Date(),
  lookbackDays = 30
): RawItem[] {
  const cutoffMs = now.getTime() - lookbackDays * 24 * 60 * 60 * 1000;
  const recentEntries = seenStore.entries.filter((e) => {
    const t = Date.parse(e.seenAt);
    return Number.isNaN(t) ? true : t >= cutoffMs;
  });

  const seenUrls = new Set(recentEntries.map((e) => normalizeUrl(e.url)));
  const seenTitles = recentEntries.map((e) => e.titleNorm).filter(Boolean);

  const batchUrls = new Set<string>();
  const batchTitles: string[] = [];
  const result: RawItem[] = [];

  for (const item of items) {
    const normUrl = normalizeUrl(item.url);
    const normTitle = normalizeTitle(item.title);
    if (!normUrl || !normTitle) continue;
    if (seenUrls.has(normUrl) || batchUrls.has(normUrl)) continue;

    const isSimilarToSeen = seenTitles.some((t) => t === normTitle || jaccardSimilarity(t, normTitle) >= 0.82);
    const isSimilarInBatch = batchTitles.some((t) => t === normTitle || jaccardSimilarity(t, normTitle) >= 0.82);
    if (isSimilarToSeen || isSimilarInBatch) continue;

    batchUrls.add(normUrl);
    batchTitles.push(normTitle);
    result.push({ ...item, url: normUrl, id: item.id || hashId(normUrl) });
  }

  return result;
}

export function saveSeenStore(
  seenFilePath: string,
  existing: SeenStore,
  newlyPushed: Array<{ url: string; title: string }>,
  now = new Date(),
  retainDays = 60
): void {
  const cutoffMs = now.getTime() - retainDays * 24 * 60 * 60 * 1000;
  const kept = existing.entries.filter((e) => {
    const t = Date.parse(e.seenAt);
    return Number.isNaN(t) ? false : t >= cutoffMs;
  });
  const nowIso = now.toISOString();
  const seenUrlSet = new Set(kept.map((e) => normalizeUrl(e.url)));

  for (const item of newlyPushed) {
    const url = normalizeUrl(item.url);
    if (!url || seenUrlSet.has(url)) continue;
    seenUrlSet.add(url);
    kept.push({
      url,
      titleNorm: normalizeTitle(item.title),
      seenAt: nowIso,
    });
  }

  fs.mkdirSync(path.dirname(seenFilePath), { recursive: true });
  fs.writeFileSync(seenFilePath, JSON.stringify({ entries: kept }, null, 2), 'utf8');
}
