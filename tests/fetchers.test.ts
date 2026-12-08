import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseArxivXml,
  parseGitHubRepos,
  parseHackerNewsHits,
  parseHuggingFacePapers,
  parseRssXml,
} from '../src/pipeline/fetchers.ts';

test('parseRssXml parses RSS 2.0 feed items', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0"><channel><title>Test</title>
    <item>
      <title>Gemini 2.5 Flash Update</title>
      <link>https://blog.google/ai/gemini-update/?utm_source=rss</link>
      <description><![CDATA[<p>Faster reasoning &amp; free tier.</p>]]></description>
      <pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate>
    </item>
  </channel></rss>`;

  const items = parseRssXml(xml, 'Google AI Blog', 'tools', 1.3);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Gemini 2.5 Flash Update');
  assert.equal(items[0].url, 'https://blog.google/ai/gemini-update');
  assert.equal(items[0].hintCategory, 'tools');
  assert.match(items[0].snippet, /Faster reasoning & free tier/);
});

test('parseArxivXml parses Atom entries for cs.CV', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <id>http://arxiv.org/abs/2612.00123v1</id>
      <published>2026-12-07T02:00:00Z</published>
      <title>Sparse 3D Gaussian World Models</title>
      <summary>We propose a novel 3D vision world model with 4x faster rendering.</summary>
      <link rel="alternate" type="text/html" href="https://arxiv.org/abs/2612.00123v1"/>
    </entry>
  </feed>`;

  const items = parseArxivXml(xml, 'cs.CV');
  assert.equal(items.length, 1);
  assert.equal(items[0].source, 'arXiv cs.CV');
  assert.equal(items[0].hintCategory, 'papers');
  assert.equal(items[0].extra?.arxivId, '2612.00123');
});

test('parseHackerNewsHits, parseGitHubRepos, and parseHuggingFacePapers normalize fields', () => {
  const hn = parseHackerNewsHits(
    {
      hits: [
        { objectID: '1', title: 'Low score', points: 5 },
        { objectID: '2', title: 'Show HN: Open MCP Server', url: 'https://example.com/mcp', points: 120, num_comments: 30 },
      ],
    },
    25
  );
  assert.equal(hn.length, 1);
  assert.equal(hn[0].source, 'Hacker News');

  const gh = parseGitHubRepos(
    {
      items: [
        {
          full_name: 'org/vision-agent',
          html_url: 'https://github.com/org/vision-agent',
          description: 'Multimodal CV agent',
          stargazers_count: 540,
          language: 'TypeScript',
          topics: ['ai', 'computer-vision'],
        },
      ],
    },
    80
  );
  assert.equal(gh.length, 1);
  assert.equal(gh[0].hintCategory, 'opensource');
  assert.equal(gh[0].extra?.codeUrl, 'https://github.com/org/vision-agent');

  const hf = parseHuggingFacePapers(
    [
      {
        paper: {
          id: '2612.04567',
          title: 'Visual Reasoning via Test-Time Scaling',
          summary: 'Improves multimodal reasoning.',
          upvotes: 42,
          githubRepo: 'https://github.com/org/vtts',
        },
      },
    ],
    10
  );
  assert.equal(hf.length, 1);
  assert.equal(hf[0].source, 'HF Daily Papers');
  assert.equal(hf[0].extra?.codeUrl, 'https://github.com/org/vtts');
});
