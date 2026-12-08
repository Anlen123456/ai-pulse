import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import type { RuntimeConfig } from '../config.ts';
import type { EditionData } from '../types.ts';
import { renderDigestEmailHtml, renderDigestPlainText } from './emailTemplate.ts';

export interface SendMailResult {
  sent: boolean;
  previewPath: string;
  reason?: string;
}

export async function deliverDigestEmail(
  edition: EditionData,
  runtime: RuntimeConfig,
  options: { dryRun: boolean; skipEmail: boolean }
): Promise<SendMailResult> {
  const html = renderDigestEmailHtml(edition, runtime.siteUrl, runtime.siteTitle);
  const text = renderDigestPlainText(edition, runtime.siteUrl);

  const previewDir = path.join(runtime.rootDir, 'preview');
  fs.mkdirSync(previewDir, { recursive: true });
  const previewPath = path.join(previewDir, 'latest-email.html');
  fs.writeFileSync(previewPath, html, 'utf8');

  if (options.dryRun || options.skipEmail) {
    return {
      sent: false,
      previewPath,
      reason: options.dryRun ? 'dry-run 模式：仅生成本地 HTML 预览，未发送邮件' : '指定了 --skip-email',
    };
  }

  if (!runtime.gmailUser || !runtime.gmailAppPassword || !runtime.mailTo) {
    return {
      sent: false,
      previewPath,
      reason: '缺少 GMAIL_USER / GMAIL_APP_PASSWORD / MAIL_TO 环境变量，已跳过发送邮件',
    };
  }

  const hotDeals = edition.items.filter((i) => i.isHotDeal).length;
  const dealTag = hotDeals > 0 ? ` [含${hotDeals}条高优羊毛]` : '';
  const subject = `🤖 AI Pulse ${edition.date} ${edition.slotLabel}${dealTag}：${edition.items[0]?.title.slice(0, 28) ?? '今日情报'}`;

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: runtime.gmailUser,
      pass: runtime.gmailAppPassword,
    },
  });

  await transporter.sendMail({
    from: `"AI Pulse" <${runtime.gmailUser}>`,
    to: runtime.mailTo,
    subject,
    text,
    html,
  });

  return { sent: true, previewPath };
}
