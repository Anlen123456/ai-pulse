import { XMLParser } from 'fast-xml-parser';
import type { KeywordsConfig, SourcesConfig } from '../config.ts';
import type { CategoryId, RawItem } from '../types.ts';
import { hashId, normalizeUrl } from './dedup.ts';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  processEntities: false,
});

const FETCH_TIMEOUT_MS = 12_000;
const USER_AGENT = 'ai-pulse-bot/1.0 (+https://github.com/ai-pulse)';

async function fetchWithTimeout(url: string, headers: Record<string, string> = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json, application/xml, text/xml, */*',
        ...headers,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function stripHtml(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toArray<T>(val: T | T[] | undefined | null): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function extractAtomLink(linkField: unknown): string {
  if (typeof linkField === 'string') return linkField;
  for (const entry of toArray(linkField as Record<string, unknown> | Record<string, unknown>[])) {
    if (typeof entry === 'string') return entry;
    const rel = String(entry['@_rel'] ?? 'alternate');
    const href = entry['@_href'];
    if (href && (rel === 'alternate' || rel === '')) return String(href);
  }
  const first = toArray(linkField as Record<string, unknown>[])[0];
  return first && typeof first === 'object' && '@_href' in first ? String(first['@_href']) : '';
}

function extractText(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && '#text' in val) {
    return String((val as { '#text': unknown })['#text'] ?? '');
  }
  return '';
}

export function parseRssXml(
  xmlText: string,
  sourceName: string,
  hintCategory?: CategoryId,
  weight = 1.0
): RawItem[] {
  const parsed = xmlParser.parse(xmlText) as Record<string, unknown>;
  const items: RawItem[] = [];

  // RSS 2.0
  const rssChannel = (parsed.rss as { channel?: { item?: unknown } } | undefined)?.channel;
  if (rssChannel?.item) {
    for (const entry of toArray(rssChannel.item as Record<string, unknown>[])) {
      const title = stripHtml(extractText(entry.title));
      const url = normalizeUrl(extractText(entry.link));
      if (!title || !url) continue;
      const snippet = stripHtml(extractText(entry.description) || extractText(entry['content:encoded'])).slice(0, 420);
      const pubDate = extractText(entry.pubDate) || extractText(entry['dc:date']) || new Date().toISOString();
      items.push({
        id: hashId(url),
        title,
        url,
        source: sourceName,
        hintCategory,
        snippet,
        publishedAt: new Date(pubDate).toString() === 'Invalid Date' ? new Date().toISOString() : new Date(pubDate).toISOString(),
        engagementScore: 40,
        weight,
      });
    }
    return items;
  }

  // Atom
  const feed = parsed.feed as { entry?: unknown } | undefined;
  if (feed?.entry) {
    for (const entry of toArray(feed.entry as Record<string, unknown>[])) {
      const title = stripHtml(extractText(entry.title));
      const url = normalizeUrl(extractAtomLink(entry.link));
      if (!title || !url) continue;
      const snippet = stripHtml(extractText(entry.summary) || extractText(entry.content)).slice(0, 420);
      const pubDate = extractText(entry.updated) || extractText(entry.published) || new Date().toISOString();
      items.push({
        id: hashId(url),
        title,
        url,
        source: sourceName,
        hintCategory,
        snippet,
        publishedAt: new Date(pubDate).toString() === 'Invalid Date' ? new Date().toISOString() : new Date(pubDate).toISOString(),
        engagementScore: 40,
        weight,
      });
    }
  }

  return items;
}

export function parseArxivXml(xmlText: string, categoryTag: string): RawItem[] {
  const parsed = xmlParser.parse(xmlText) as { feed?: { entry?: unknown } };
  const entries = toArray(parsed.feed?.entry as Record<string, unknown>[]);
  const items: RawItem[] = [];

  for (const entry of entries) {
    const title = stripHtml(extractText(entry.title));
    const rawIdUrl = extractText(entry.id);
    const link = extractAtomLink(entry.link) || rawIdUrl;
    const url = normalizeUrl(link);
    if (!title || !url) continue;

    const abstract = stripHtml(extractText(entry.summary)).slice(0, 500);
    const published = extractText(entry.published) || extractText(entry.updated) || new Date().toISOString();
    const arxivId = rawIdUrl.split('/abs/').pop()?.replace(/v\d+$/, '') ?? '';

    items.push({
      id: hashId(url),
      title,
      url,
      source: `arXiv ${categoryTag}`,
      hintCategory: 'papers',
      snippet: abstract,
      publishedAt: new Date(published).toISOString(),
      engagementScore: 45,
      weight: 1.2,
      extra: { arxivId },
    });
  }

  return items;
}

export interface HnSearchResponse {
  hits?: Array<{
    objectID?: string;
    title?: string;
    url?: string;
    points?: number;
    num_comments?: number;
    created_at?: string;
    story_text?: string;
  }>;
}

export function parseHackerNewsHits(data: HnSearchResponse, minPoints: number): RawItem[] {
  const items: RawItem[] = [];
  for (const hit of data.hits ?? []) {
    const title = (hit.title ?? '').trim();
    const points = hit.points ?? 0;
    if (!title || points < minPoints) continue;
    const url = normalizeUrl(hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`);
    items.push({
      id: hashId(url),
      title,
      url,
      source: 'Hacker News',
      snippet: stripHtml(hit.story_text ?? '').slice(0, 320) || `HN ${points} pts · ${hit.num_comments ?? 0} comments`,
      publishedAt: hit.created_at || new Date().toISOString(),
      engagementScore: points + (hit.num_comments ?? 0) * 1.5,
      weight: 1.25,
      extra: {
        upvotes: points,
        comments: hit.num_comments ?? 0,
      },
    });
  }
  return items;
}

export interface GitHubSearchResponse {
  items?: Array<{
    full_name?: string;
    html_url?: string;
    description?: string;
    stargazers_count?: number;
    language?: string;
    topics?: string[];
    pushed_at?: string;
    created_at?: string;
  }>;
}

export function parseGitHubRepos(data: GitHubSearchResponse, minStars: number): RawItem[] {
  const items: RawItem[] = [];
  for (const repo of data.items ?? []) {
    const stars = repo.stargazers_count ?? 0;
    if (!repo.full_name || !repo.html_url || stars < minStars) continue;
    const url = normalizeUrl(repo.html_url);
    const langTag = repo.language ? `[${repo.language}] ` : '';
    const topics = repo.topics?.slice(0, 4).join(', ') ?? '';
    items.push({
      id: hashId(url),
      title: `${repo.full_name} (★${stars})`,
      url,
      source: 'GitHub',
      hintCategory: 'opensource',
      snippet: `${langTag}${repo.description ?? ''}${topics ? ` · Topics: ${topics}` : ''}`.trim().slice(0, 400),
      publishedAt: repo.pushed_at || repo.created_at || new Date().toISOString(),
      engagementScore: Math.min(350, Math.round(Math.log10(stars + 10) * 75)),
      weight: 1.25,
      extra: {
        stars,
        codeUrl: url,
      },
    });
  }
  return items;
}

export interface RedditListingResponse {
  data?: {
    children?: Array<{
      data?: {
        title?: string;
        permalink?: string;
        url?: string;
        selftext?: string;
        score?: number;
        num_comments?: number;
        created_utc?: number;
        stickied?: boolean;
      };
    }>;
  };
}

export function parseRedditListing(
  data: RedditListingResponse,
  subreddit: string,
  hintCategory?: CategoryId,
  weight = 1.0
): RawItem[] {
  const items: RawItem[] = [];
  for (const child of data.data?.children ?? []) {
    const post = child.data;
    if (!post || post.stickied || !post.title) continue;
    const score = post.score ?? 0;
    if (score < 15) continue;
    const permalink = post.permalink ? `https://www.reddit.com${post.permalink}` : '';
    const targetUrl = normalizeUrl(post.url && !post.url.includes('redd.it') ? post.url : permalink);
    if (!targetUrl) continue;

    items.push({
      id: hashId(targetUrl),
      title: post.title.trim(),
      url: targetUrl,
      source: `r/${subreddit}`,
      hintCategory,
      snippet: stripHtml(post.selftext ?? '').slice(0, 380) || `Reddit ${score} upvotes · ${post.num_comments ?? 0} comments`,
      publishedAt: post.created_utc ? new Date(post.created_utc * 1000).toISOString() : new Date().toISOString(),
      engagementScore: score + (post.num_comments ?? 0) * 2,
      weight,
      extra: {
        upvotes: score,
        comments: post.num_comments ?? 0,
      },
    });
  }
  return items;
}

export type HuggingFacePaperEntry = {
  paper?: {
    id?: string;
    title?: string;
    summary?: string;
    upvotes?: number;
    publishedAt?: string;
    githubRepo?: string;
  };
  title?: string;
  summary?: string;
  publishedAt?: string;
};

export function parseHuggingFacePapers(entries: HuggingFacePaperEntry[], limit: number): RawItem[] {
  const items: RawItem[] = [];
  for (const entry of entries.slice(0, limit)) {
    const p = entry.paper;
    const paperId = p?.id;
    const title = (p?.title ?? entry.title ?? '').trim();
    if (!paperId || !title) continue;
    const url = `https://huggingface.co/papers/${paperId}`;
    const upvotes = p?.upvotes ?? 10;
    items.push({
      id: hashId(url),
      title,
      url,
      source: 'HF Daily Papers',
      hintCategory: 'papers',
      snippet: stripHtml(p?.summary ?? entry.summary ?? '').slice(0, 480),
      publishedAt: p?.publishedAt ?? entry.publishedAt ?? new Date().toISOString(),
      engagementScore: 60 + upvotes * 4,
      weight: 1.4,
      extra: {
        arxivId: paperId,
        upvotes,
        codeUrl: p?.githubRepo || undefined,
      },
    });
  }
  return items;
}

export function shouldExcludeItem(item: RawItem, keywords: KeywordsConfig): boolean {
  const haystack = `${item.title} ${item.snippet}`.toLowerCase();
  return keywords.excludeKeywords.some((kw) => haystack.includes(kw.toLowerCase()));
}

export async function fetchAllSources(
  sources: SourcesConfig,
  keywords: KeywordsConfig,
  githubToken = ''
): Promise<{ items: RawItem[]; errors: string[] }> {
  const tasks: Array<Promise<RawItem[]>> = [];
  const errors: string[] = [];

  const wrap = (label: string, fn: () => Promise<RawItem[]>) =>
    fn().catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`[${label}] ${msg}`);
      return [] as RawItem[];
    });

  // 1. RSS & Atom
  for (const feed of sources.rss) {
    tasks.push(
      wrap(`RSS:${feed.name}`, async () => {
        const res = await fetchWithTimeout(feed.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        return parseRssXml(xml, feed.name, feed.hintCategory, feed.weight).slice(0, 12);
      })
    );
  }

  // 2. Hacker News (Algolia)
  if (sources.hackerNews.enabled) {
    const sinceSec = Math.floor((Date.now() - 48 * 60 * 60 * 1000) / 1000);
    for (const q of sources.hackerNews.queries) {
      tasks.push(
        wrap(`HN:${q.slice(0, 20)}`, async () => {
          const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
            q
          )}&tags=story&numericFilters=created_at_i>${sinceSec},points>=${sources.hackerNews.minPoints}&hitsPerPage=${sources.hackerNews.limitPerQuery}`;
          const res = await fetchWithTimeout(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as HnSearchResponse;
          return parseHackerNewsHits(data, sources.hackerNews.minPoints);
        })
      );
    }
  }

  // 3. GitHub Search
  if (sources.github.enabled) {
    const date7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const date14d = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    for (const rawQuery of sources.github.queries) {
      const query = rawQuery.replace('{DATE_7D}', date7d).replace('{DATE_14D}', date14d);
      tasks.push(
        wrap(`GitHub:${query.slice(0, 24)}`, async () => {
          const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(
            query
          )}&sort=stars&order=desc&per_page=${sources.github.limitPerQuery}`;
          const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
          if (githubToken) headers.Authorization = `Bearer ${githubToken}`;
          const res = await fetchWithTimeout(url, headers);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as GitHubSearchResponse;
          return parseGitHubRepos(data, sources.github.minStars);
        })
      );
    }
  }

  // 4. Reddit JSON
  if (sources.reddit.enabled) {
    for (const sub of sources.reddit.subreddits) {
      tasks.push(
        wrap(`Reddit:r/${sub.name}`, async () => {
          const url = `https://www.reddit.com/r/${encodeURIComponent(sub.name)}/hot.json?limit=${sources.reddit.limitPerSubreddit}`;
          const res = await fetchWithTimeout(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as RedditListingResponse;
          return parseRedditListing(data, sub.name, sub.hintCategory, sub.weight);
        })
      );
    }
  }

  // 5. Frontier Papers (HF Daily Papers + arXiv)
  if (sources.papers.huggingfaceDaily) {
    tasks.push(
      wrap('HF Daily Papers', async () => {
        const res = await fetchWithTimeout('https://huggingface.co/api/daily_papers');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as HuggingFacePaperEntry[];
        return parseHuggingFacePapers(data, sources.papers.huggingfaceLimit);
      })
    );
  }

  for (const cat of sources.papers.arxivCategories) {
    tasks.push(
      wrap(`arXiv:${cat}`, async () => {
        const url = `https://export.arxiv.org/api/query?search_query=cat:${encodeURIComponent(
          cat
        )}&sortBy=submittedDate&sortOrder=descending&max_results=${sources.papers.arxivLimitPerCategory}`;
        const res = await fetchWithTimeout(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        return parseArxivXml(xml, cat);
      })
    );
  }

  const settled = await Promise.all(tasks);
  const all = settled.flat().filter((item) => !shouldExcludeItem(item, keywords));
  return { items: all, errors };
}
