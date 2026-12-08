import { CATEGORY_META, type CategoryId, type DigestItem, type EditionData } from '../types.ts';

const SECTION_ORDER: CategoryId[] = ['deals', 'tools', 'papers', 'opensource', 'tips'];

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderItemCard(item: DigestItem): string {
  const meta = CATEGORY_META[item.category];
  const noteLabel =
    item.category === 'deals'
      ? '🎁 羊毛提示'
      : item.category === 'papers'
      ? '💡 核心 Idea'
      : '📌 实操看点';

  const hotBadge = item.isHotDeal
    ? `<span style="display:inline-block;background:#fff1f2;color:#e11d48;border:1px solid #fecdd3;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;margin-right:6px;">限时高优</span>`
    : '';

  const cleanedNote = item.actionNote
    ? item.actionNote.replace(/^(核心\s*Idea|羊毛提示|实操看点)[：:\s]+/i, '').trim()
    : '';

  const actionBlock = cleanedNote
    ? `<div style="margin-top:8px;padding:8px 10px;background:#f8fafc;border-left:3px solid ${meta.accent};border-radius:4px;font-size:13px;line-height:1.5;color:#334155;"><strong>${noteLabel}：</strong>${escapeHtml(
        cleanedNote
      )}</div>`
    : '';

  const codeLink = item.codeUrl
    ? `&nbsp;·&nbsp;<a href="${escapeHtml(item.codeUrl)}" style="color:${meta.accent};text-decoration:none;font-weight:600;">GitHub 代码 ↗</a>`
    : '';

  return `
    <div style="padding:14px 16px;margin-bottom:12px;border:1px solid #e2e8f0;border-radius:10px;background:#ffffff;">
      <div style="margin-bottom:6px;">
        ${hotBadge}
        <span style="display:inline-block;font-size:11px;font-weight:600;color:#64748b;background:#f1f5f9;padding:2px 8px;border-radius:999px;">${escapeHtml(
          item.source
        )}</span>
        <span style="font-size:11px;color:#94a3b8;margin-left:6px;">推荐指数 ${item.score}/10</span>
      </div>
      <div style="font-size:16px;font-weight:700;line-height:1.4;margin-bottom:6px;">
        <a href="${escapeHtml(item.url)}" style="color:#0f172a;text-decoration:none;">${escapeHtml(
    item.title
  )}</a>
      </div>
      <div style="font-size:14px;line-height:1.6;color:#475569;">${escapeHtml(item.summary)}</div>
      ${actionBlock}
      <div style="margin-top:10px;font-size:12px;">
        <a href="${escapeHtml(item.url)}" style="color:${meta.accent};text-decoration:none;font-weight:600;">阅读原文 ↗</a>${codeLink}
      </div>
    </div>
  `;
}

export function renderDigestEmailHtml(edition: EditionData, siteUrl: string, siteTitle: string): string {
  const grouped = new Map<CategoryId, DigestItem[]>();
  for (const cat of SECTION_ORDER) grouped.set(cat, []);
  for (const item of edition.items) {
    grouped.get(item.category)?.push(item);
  }

  const sectionsHtml = SECTION_ORDER.map((cat) => {
    const list = grouped.get(cat) ?? [];
    if (list.length === 0) return '';
    const meta = CATEGORY_META[cat];
    return `
      <div style="margin-top:24px;">
        <h2 style="margin:0 0 12px 0;font-size:17px;font-weight:700;color:#0f172a;border-bottom:2px solid ${meta.accent};padding-bottom:6px;">
          ${meta.emoji} ${escapeHtml(meta.label)} <span style="font-size:13px;font-weight:500;color:#64748b;">(${list.length})</span>
        </h2>
        ${list.map(renderItemCard).join('\n')}
      </div>
    `;
  }).join('\n');

  const safeSiteUrl = escapeHtml(siteUrl);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(siteTitle)} · ${escapeHtml(edition.date)} ${escapeHtml(edition.slotLabel)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:#0f172a;">
  <div style="max-width:680px;margin:0 auto;padding:20px 12px;">
    <div style="background:linear-gradient(135deg,#0f172a 0%,#1e293b 100%);color:#ffffff;padding:24px 22px;border-radius:14px;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;font-weight:700;">
        ${escapeHtml(siteTitle)}
      </div>
      <h1 style="margin:6px 0 8px 0;font-size:22px;line-height:1.3;">
        ${escapeHtml(edition.date)} ${escapeHtml(edition.slotLabel)} · 最新 AI 情报与羊毛
      </h1>
      <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#e2e8f0;">
        ${escapeHtml(edition.leadSummary)}
      </p>
      <a href="${safeSiteUrl}" style="display:inline-block;background:#3b82f6;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:9px 16px;border-radius:8px;">
        🌐 打开个人归档网站（支持检索与分类筛选）
      </a>
    </div>

    <div style="margin-top:16px;padding:10px 14px;background:#ffffff;border-radius:10px;border:1px solid #e2e8f0;font-size:12px;color:#475569;">
      本期扫描 <strong>${edition.stats.scannedCount}</strong> 条原始动态，精选 <strong>${edition.stats.selectedCount}</strong> 条高价值情报
      · 🔥 羊毛 <strong>${edition.stats.byCategory.deals}</strong>
      · 🛠️ 工具 <strong>${edition.stats.byCategory.tools}</strong>
      · 📄 论文 <strong>${edition.stats.byCategory.papers}</strong>
      · ⭐ 开源 <strong>${edition.stats.byCategory.opensource}</strong>
    </div>

    ${sectionsHtml}

    <div style="margin-top:28px;padding:16px;text-align:center;font-size:12px;color:#64748b;border-top:1px solid #cbd5e1;">
      <div>由 GitHub Actions + Gemini 自动生成推送 · <a href="${safeSiteUrl}" style="color:#2563eb;text-decoration:none;">查看全部历史归档</a> · <a href="${safeSiteUrl}/feed.xml" style="color:#2563eb;text-decoration:none;">RSS 订阅</a></div>
    </div>
  </div>
</body>
</html>`;
}

export function renderDigestPlainText(edition: EditionData, siteUrl: string): string {
  const lines: string[] = [
    `AI Pulse ${edition.date} ${edition.slotLabel}`,
    edition.leadSummary,
    `在线归档: ${siteUrl}`,
    '',
  ];
  for (const cat of SECTION_ORDER) {
    const items = edition.items.filter((i) => i.category === cat);
    if (items.length === 0) continue;
    const meta = CATEGORY_META[cat];
    lines.push(`=== ${meta.emoji} ${meta.label} ===`);
    for (const item of items) {
      lines.push(`- ${item.title} [${item.source}]`);
      lines.push(`  ${item.summary}`);
      if (item.actionNote) lines.push(`  提示: ${item.actionNote}`);
      lines.push(`  链接: ${item.url}`);
      lines.push('');
    }
  }
  return lines.join('\n');
}
