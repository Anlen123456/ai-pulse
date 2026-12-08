import fs from 'node:fs';
import path from 'node:path';
import type { EditionData, EditionIndex, EditionIndexEntry } from '../types.ts';
import { escapeHtml } from './emailTemplate.ts';

export function buildRssXml(editions: EditionData[], siteUrl: string, siteTitle: string): string {
  const itemsXml = editions
    .slice(0, 20)
    .map((ed) => {
      const link = `${siteUrl}/?edition=${encodeURIComponent(ed.id)}`;
      const bulletList = ed.items
        .map((i) => `<li><strong>[${escapeHtml(i.source)}]</strong> <a href="${escapeHtml(i.url)}">${escapeHtml(i.title)}</a> — ${escapeHtml(i.summary)}</li>`)
        .join('');
      const desc = `<p>${escapeHtml(ed.leadSummary)}</p><ul>${bulletList}</ul>`;
      return `    <item>
      <title>${escapeHtml(`${ed.date} ${ed.slotLabel} · ${ed.leadSummary.slice(0, 42)}`)}</title>
      <link>${escapeHtml(link)}</link>
      <guid isPermaLink="false">${escapeHtml(ed.id)}</guid>
      <pubDate>${new Date(ed.generatedAt).toUTCString()}</pubDate>
      <description><![CDATA[${desc}]]></description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <title>${escapeHtml(siteTitle)}</title>
    <link>${escapeHtml(siteUrl)}</link>
    <description>最新 AI 工具功能、限时羊毛、前沿大模型/CV 论文 Idea 与 GitHub 开源项目早晚报</description>
    <language>zh-CN</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;
}

export function copyDirRecursive(srcDir: string, destDir: string): void {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function syncDataToWebPublic(rootDir: string): void {
  const dataDir = path.join(rootDir, 'data');
  const webDataDir = path.join(rootDir, 'web', 'public', 'data');
  fs.mkdirSync(webDataDir, { recursive: true });

  const indexPath = path.join(dataDir, 'index.json');
  if (!fs.existsSync(indexPath)) {
    const emptyIndex: EditionIndex = { updatedAt: new Date().toISOString(), editions: [] };
    fs.writeFileSync(path.join(webDataDir, 'index.json'), JSON.stringify(emptyIndex, null, 2), 'utf8');
    return;
  }

  fs.copyFileSync(indexPath, path.join(webDataDir, 'index.json'));
  const editionsSrc = path.join(dataDir, 'editions');
  if (fs.existsSync(editionsSrc)) {
    copyDirRecursive(editionsSrc, path.join(webDataDir, 'editions'));
  }
}

export function saveEditionArchive(
  rootDir: string,
  edition: EditionData,
  siteUrl: string,
  siteTitle: string,
  dryRun: boolean
): void {
  if (dryRun) {
    const previewDir = path.join(rootDir, 'preview');
    fs.mkdirSync(previewDir, { recursive: true });
    fs.writeFileSync(path.join(previewDir, 'latest-edition.json'), JSON.stringify(edition, null, 2), 'utf8');
    return;
  }

  const dataDir = path.join(rootDir, 'data');
  const editionsDir = path.join(dataDir, 'editions');
  fs.mkdirSync(editionsDir, { recursive: true });

  const editionPath = path.join(editionsDir, `${edition.id}.json`);
  fs.writeFileSync(editionPath, JSON.stringify(edition, null, 2), 'utf8');

  const indexPath = path.join(dataDir, 'index.json');
  let existingIndex: EditionIndex = { updatedAt: edition.generatedAt, editions: [] };
  if (fs.existsSync(indexPath)) {
    try {
      existingIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as EditionIndex;
    } catch {
      existingIndex = { updatedAt: edition.generatedAt, editions: [] };
    }
  }

  const newEntry: EditionIndexEntry = {
    id: edition.id,
    date: edition.date,
    slot: edition.slot,
    slotLabel: edition.slotLabel,
    generatedAt: edition.generatedAt,
    leadSummary: edition.leadSummary,
    itemCount: edition.items.length,
    hotDealCount: edition.items.filter((i) => i.isHotDeal).length,
    byCategory: edition.stats.byCategory,
  };

  const filtered = (existingIndex.editions ?? []).filter((e) => e.id !== edition.id);
  const updatedEditions = [newEntry, ...filtered].slice(0, 90);
  const nextIndex: EditionIndex = {
    updatedAt: edition.generatedAt,
    editions: updatedEditions,
  };
  fs.writeFileSync(indexPath, JSON.stringify(nextIndex, null, 2), 'utf8');

  // Build RSS from latest editions
  const fullEditions: EditionData[] = [];
  for (const meta of updatedEditions.slice(0, 20)) {
    const p = path.join(editionsDir, `${meta.id}.json`);
    if (fs.existsSync(p)) {
      try {
        fullEditions.push(JSON.parse(fs.readFileSync(p, 'utf8')) as EditionData);
      } catch {
        // skip corrupted file
      }
    }
  }

  const webPublicDir = path.join(rootDir, 'web', 'public');
  fs.mkdirSync(webPublicDir, { recursive: true });
  fs.writeFileSync(path.join(webPublicDir, 'feed.xml'), buildRssXml(fullEditions, siteUrl, siteTitle), 'utf8');
  syncDataToWebPublic(rootDir);
}
