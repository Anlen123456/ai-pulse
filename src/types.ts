export type CategoryId = 'tools' | 'deals' | 'papers' | 'opensource' | 'tips';

export type EditionSlot = 'am' | 'pm';

export interface RawItem {
  id: string;
  title: string;
  url: string;
  source: string;
  hintCategory?: CategoryId;
  snippet: string;
  publishedAt: string;
  engagementScore: number;
  weight: number;
  extra?: {
    stars?: number;
    upvotes?: number;
    comments?: number;
    arxivId?: string;
    codeUrl?: string;
  };
}

export interface DigestItem {
  id: string;
  title: string;
  originalTitle: string;
  url: string;
  source: string;
  category: CategoryId;
  summary: string;
  actionNote?: string;
  codeUrl?: string;
  isHotDeal: boolean;
  score: number;
  publishedAt: string;
}

export interface EditionData {
  id: string; // e.g. "2026-12-08-am"
  date: string; // "2026-12-08"
  slot: EditionSlot;
  slotLabel: string; // "早报" | "晚报"
  generatedAt: string;
  leadSummary: string;
  stats: {
    scannedCount: number;
    selectedCount: number;
    byCategory: Record<CategoryId, number>;
  };
  items: DigestItem[];
}

export interface EditionIndexEntry {
  id: string;
  date: string;
  slot: EditionSlot;
  slotLabel: string;
  generatedAt: string;
  leadSummary: string;
  itemCount: number;
  hotDealCount: number;
  byCategory: Record<CategoryId, number>;
}

export interface EditionIndex {
  updatedAt: string;
  editions: EditionIndexEntry[];
}

export const CATEGORY_META: Record<
  CategoryId,
  { label: string; shortLabel: string; emoji: string; accent: string }
> = {
  deals: {
    label: 'AI 羊毛与限时福利',
    shortLabel: 'AI 羊毛',
    emoji: '🔥',
    accent: '#ea580c',
  },
  tools: {
    label: '最新 AI 工具与模型',
    shortLabel: '工具与模型',
    emoji: '🛠️',
    accent: '#2563eb',
  },
  papers: {
    label: '前沿论文与 CV/大模型 Idea',
    shortLabel: '前沿论文',
    emoji: '📄',
    accent: '#7c3aed',
  },
  opensource: {
    label: 'GitHub 热门开源项目',
    shortLabel: 'GitHub 开源',
    emoji: '⭐',
    accent: '#059669',
  },
  tips: {
    label: '实战技巧与工作流',
    shortLabel: '实战技巧',
    emoji: '💡',
    accent: '#d97706',
  },
};
