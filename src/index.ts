import path from 'node:path';
import { getRuntimeConfig, loadKeywordsConfig, loadSourcesConfig } from './config.ts';
import { saveEditionArchive } from './output/archive.ts';
import { deliverDigestEmail } from './output/mailer.ts';
import { deduplicateItems, loadSeenStore, saveSeenStore } from './pipeline/dedup.ts';
import { fetchAllSources } from './pipeline/fetchers.ts';
import { selectCandidates, summarizeItems } from './pipeline/summarizer.ts';
import type { CategoryId, EditionData, EditionSlot } from './types.ts';

function getBeijingTimeParts(now = new Date()): { date: string; hour: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')) || 0,
  };
}

function parseCliArgs(argv: string[]): {
  dryRun: boolean;
  skipEmail: boolean;
  slot?: EditionSlot;
} {
  const dryRun = argv.includes('--dry-run');
  const skipEmail = argv.includes('--skip-email');
  const slotArg = argv.find((a) => a.startsWith('--slot='));
  const slotVal = slotArg?.split('=')[1];
  const slot: EditionSlot | undefined = slotVal === 'am' || slotVal === 'pm' ? slotVal : undefined;
  return { dryRun, skipEmail, slot };
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const runtime = getRuntimeConfig(process.cwd());
  const sources = loadSourcesConfig(runtime.rootDir);
  const keywords = loadKeywordsConfig(runtime.rootDir);

  const { date, hour } = getBeijingTimeParts();
  const slot: EditionSlot = args.slot ?? (hour < 13 ? 'am' : 'pm');
  const slotLabel = slot === 'am' ? '早报' : '晚报';
  const editionId = `${date}-${slot}`;

  console.log(`[AI Pulse] 开始生成 ${editionId} (${slotLabel}) | dryRun=${args.dryRun}`);

  const { items: rawItems, errors } = await fetchAllSources(sources, keywords, runtime.githubToken);
  console.log(`[Fetch] 共采集原始条目 ${rawItems.length} 条${errors.length > 0 ? `，${errors.length} 个源异常` : ''}`);
  for (const err of errors) {
    console.warn(`  ⚠ ${err}`);
  }

  const seenPath = path.join(runtime.rootDir, 'data', 'seen.json');
  const seenStore = loadSeenStore(seenPath);
  const freshItems = deduplicateItems(rawItems, seenStore);
  console.log(`[Dedup] 去重后剩余 ${freshItems.length} 条新鲜条目`);

  const candidates = selectCandidates(freshItems, keywords, 32);
  const summaryResult = await summarizeItems(candidates, keywords, runtime, 18);
  if (summaryResult.warning) {
    console.warn(`[Summarize] ${summaryResult.warning}`);
  }
  console.log(`[Summarize] 精选 ${summaryResult.items.length} 条 (LLM=${summaryResult.usedLlm})`);

  const byCategory: Record<CategoryId, number> = {
    deals: 0,
    tools: 0,
    papers: 0,
    opensource: 0,
    tips: 0,
  };
  for (const item of summaryResult.items) {
    byCategory[item.category]++;
  }

  const edition: EditionData = {
    id: editionId,
    date,
    slot,
    slotLabel,
    generatedAt: new Date().toISOString(),
    leadSummary: summaryResult.leadSummary,
    stats: {
      scannedCount: rawItems.length,
      selectedCount: summaryResult.items.length,
      byCategory,
    },
    items: summaryResult.items,
  };

  if (edition.items.length === 0) {
    console.log('[AI Pulse] 本次没有新的内容可推送，结束运行。');
    return;
  }

  saveEditionArchive(runtime.rootDir, edition, runtime.siteUrl, runtime.siteTitle, args.dryRun);
  if (!args.dryRun) {
    saveSeenStore(
      seenPath,
      seenStore,
      edition.items.map((i) => ({ url: i.url, title: i.originalTitle }))
    );
  }

  const mailResult = await deliverDigestEmail(edition, runtime, {
    dryRun: args.dryRun,
    skipEmail: args.skipEmail,
  });

  if (mailResult.sent) {
    console.log(`[Mailer] 邮件已成功发送至 ${runtime.mailTo}`);
  } else {
    console.log(`[Mailer] ${mailResult.reason} (预览文件: ${mailResult.previewPath})`);
  }
}

main().catch((err) => {
  console.error('[AI Pulse] 运行失败:', err);
  process.exit(1);
});
