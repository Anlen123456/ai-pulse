import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const RssSourceSchema = z.object({
  name: z.string(),
  url: z.string().url(),
  hintCategory: z.enum(['tools', 'deals', 'papers', 'opensource', 'tips']).optional(),
  weight: z.number().default(1.0),
});

export const SourcesConfigSchema = z.object({
  rss: z.array(RssSourceSchema).default([]),
  hackerNews: z
    .object({
      enabled: z.boolean().default(true),
      queries: z.array(z.string()).default([]),
      minPoints: z.number().default(20),
      limitPerQuery: z.number().default(20),
    })
    .default({}),
  github: z
    .object({
      enabled: z.boolean().default(true),
      queries: z.array(z.string()).default([]),
      minStars: z.number().default(50),
      limitPerQuery: z.number().default(12),
    })
    .default({}),
  reddit: z
    .object({
      enabled: z.boolean().default(true),
      subreddits: z
        .array(
          z.object({
            name: z.string(),
            hintCategory: z.enum(['tools', 'deals', 'papers', 'opensource', 'tips']).optional(),
            weight: z.number().default(1.0),
          })
        )
        .default([]),
      limitPerSubreddit: z.number().default(12),
    })
    .default({}),
  papers: z
    .object({
      huggingfaceDaily: z.boolean().default(true),
      huggingfaceLimit: z.number().default(15),
      arxivCategories: z.array(z.string()).default(['cs.CV', 'cs.CL', 'cs.LG']),
      arxivLimitPerCategory: z.number().default(8),
    })
    .default({}),
});

export const KeywordsConfigSchema = z.object({
  dealKeywords: z.array(z.string()).default([]),
  paperKeywords: z.array(z.string()).default([]),
  toolKeywords: z.array(z.string()).default([]),
  tipKeywords: z.array(z.string()).default([]),
  excludeKeywords: z.array(z.string()).default([]),
});

export type SourcesConfig = z.infer<typeof SourcesConfigSchema>;
export type KeywordsConfig = z.infer<typeof KeywordsConfigSchema>;

export function loadDotEnv(rootDir = process.cwd()): void {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

export function loadSourcesConfig(rootDir = process.cwd()): SourcesConfig {
  const filePath = path.join(rootDir, 'config', 'sources.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return SourcesConfigSchema.parse(raw);
}

export function loadKeywordsConfig(rootDir = process.cwd()): KeywordsConfig {
  const filePath = path.join(rootDir, 'config', 'keywords.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return KeywordsConfigSchema.parse(raw);
}

export interface RuntimeConfig {
  rootDir: string;
  gmailUser: string;
  gmailAppPassword: string;
  mailTo: string;
  llmProvider: string;
  llmBaseUrl: string;
  llmApiKey: string;
  llmModel: string;
  siteUrl: string;
  siteTitle: string;
  githubToken: string;
}

export function getRuntimeConfig(rootDir = process.cwd()): RuntimeConfig {
  loadDotEnv(rootDir);
  return {
    rootDir,
    gmailUser: process.env.GMAIL_USER?.trim() ?? '',
    gmailAppPassword: process.env.GMAIL_APP_PASSWORD?.trim() ?? '',
    mailTo: process.env.MAIL_TO?.trim() || process.env.GMAIL_USER?.trim() || '',
    llmProvider: process.env.LLM_PROVIDER?.trim() || 'gemini',
    llmBaseUrl: (
      process.env.LLM_BASE_URL?.trim() ||
      'https://generativelanguage.googleapis.com/v1beta/openai'
    ).replace(/\/+$/, ''),
    llmApiKey: process.env.LLM_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || '',
    llmModel: process.env.LLM_MODEL?.trim() || 'gemini-3.5-flash-lite',
    siteUrl: (process.env.SITE_URL?.trim() || 'https://example.github.io/ai-pulse').replace(/\/+$/, ''),
    siteTitle: process.env.SITE_TITLE?.trim() || 'AI Pulse · 每日 AI 情报与羊毛站',
    githubToken: process.env.GITHUB_TOKEN?.trim() || '',
  };
}
