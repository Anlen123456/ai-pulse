import {
  Bookmark,
  Check,
  Code2,
  ExternalLink,
  Flame,
  Moon,
  Rss,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CATEGORY_META,
  type CategoryId,
  type DigestItem,
  type EditionData,
  type EditionIndex,
} from '../../src/types.ts';

type FilterTab = 'all' | 'saved' | CategoryId;

const TAB_LIST: Array<{ id: FilterTab; label: string }> = [
  { id: 'all', label: '全部资讯' },
  { id: 'deals', label: '🔥 AI 羊毛' },
  { id: 'tools', label: '🛠️ 工具与模型' },
  { id: 'papers', label: '📄 前沿论文 & Idea' },
  { id: 'opensource', label: '⭐ GitHub 开源' },
  { id: 'tips', label: '💡 实战技巧' },
  { id: 'saved', label: '🔖 我的收藏' },
];

function useLocalSet(storageKey: string) {
  const [setState, setSetState] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });

  const toggle = (id: string) => {
    setSetState((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(storageKey, JSON.stringify([...next]));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  return { has: (id: string) => setState.has(id), toggle, count: setState.size };
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return (localStorage.getItem('ai-pulse-theme') as 'light' | 'dark') || 'light';
    } catch {
      return 'light';
    }
  });

  const [index, setIndex] = useState<EditionIndex | null>(null);
  const [selectedEditionId, setSelectedEditionId] = useState<string>('');
  const [editionsCache, setEditionsCache] = useState<Record<string, EditionData>>({});
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [hotOnly, setHotOnly] = useState(false);
  const [searchAllEditions, setSearchAllEditions] = useState(false);
  const [loading, setLoading] = useState(true);

  const bookmarks = useLocalSet('ai-pulse-bookmarks');
  const readMarks = useLocalSet('ai-pulse-read');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('ai-pulse-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    async function loadIndex() {
      setLoading(true);
      try {
        const res = await fetch('./data/index.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as EditionIndex;
        if (cancelled) return;
        setIndex(data);

        const urlEdition = new URLSearchParams(window.location.search).get('edition');
        const initialId =
          urlEdition && data.editions.some((e) => e.id === urlEdition)
            ? urlEdition
            : data.editions[0]?.id || '';
        setSelectedEditionId(initialId);
      } catch {
        if (!cancelled) setIndex({ updatedAt: '', editions: [] });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadIndex();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedEditionId || editionsCache[selectedEditionId]) return;
    let cancelled = false;
    fetch(`./data/editions/${encodeURIComponent(selectedEditionId)}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((ed: EditionData | null) => {
        if (!cancelled && ed) {
          setEditionsCache((prev) => ({ ...prev, [ed.id]: ed }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedEditionId, editionsCache]);

  // Preload recent editions when cross-edition search or "saved" tab is active
  useEffect(() => {
    if (!index || (!searchAllEditions && activeTab !== 'saved')) return;
    const missing = index.editions
      .slice(0, 20)
      .map((e) => e.id)
      .filter((id) => !editionsCache[id]);
    if (missing.length === 0) return;

    Promise.all(
      missing.map((id) =>
        fetch(`./data/editions/${encodeURIComponent(id)}.json`)
          .then((r) => (r.ok ? (r.json() as Promise<EditionData>) : null))
          .catch(() => null)
      )
    ).then((loaded) => {
      const additions: Record<string, EditionData> = {};
      for (const ed of loaded) {
        if (ed) additions[ed.id] = ed;
      }
      if (Object.keys(additions).length > 0) {
        setEditionsCache((prev) => ({ ...prev, ...additions }));
      }
    });
  }, [index, searchAllEditions, activeTab, editionsCache]);

  const currentEdition = selectedEditionId ? editionsCache[selectedEditionId] : undefined;

  const displayedItems = useMemo(() => {
    let pool: Array<DigestItem & { editionLabel?: string }> = [];

    if (searchAllEditions || activeTab === 'saved') {
      const seen = new Set<string>();
      for (const meta of index?.editions ?? []) {
        const ed = editionsCache[meta.id];
        if (!ed) continue;
        for (const item of ed.items) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          pool.push({ ...item, editionLabel: `${ed.date} ${ed.slotLabel}` });
        }
      }
    } else if (currentEdition) {
      pool = currentEdition.items;
    }

    const q = query.trim().toLowerCase();
    return pool.filter((item) => {
      if (activeTab === 'saved' && !bookmarks.has(item.id)) return false;
      if (activeTab !== 'all' && activeTab !== 'saved' && item.category !== activeTab) return false;
      if (hotOnly && !item.isHotDeal) return false;
      if (q) {
        const hay = `${item.title} ${item.originalTitle} ${item.summary} ${item.actionNote ?? ''} ${item.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeTab, bookmarks, currentEdition, editionsCache, hotOnly, index, query, searchAllEditions]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Sparkles size={22} />
          </div>
          <div>
            <h1>AI Pulse · 个人 AI 情报站</h1>
            <p>早 08:00 / 晚 17:00 自动更新 · 工具发布 · 限时羊毛 · CV/大模型论文 Idea</p>
          </div>
        </div>
        <div className="topbar-actions">
          <button
            className={`btn ${hotOnly ? 'btn-active' : ''}`}
            onClick={() => setHotOnly((v) => !v)}
            type="button"
          >
            <Flame size={15} />
            仅看高优羊毛
          </button>
          <a className="btn" href="./feed.xml" target="_blank" rel="noreferrer">
            <Rss size={15} />
            RSS
          </a>
          <button
            className="btn"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            type="button"
            aria-label="切换主题"
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            {theme === 'light' ? '深色' : '浅色'}
          </button>
        </div>
      </header>

      <div className="controls-bar">
        <label className="search-box">
          <Search size={16} color="var(--text-subtle)" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索工具名、免费额度、论文关键词或 GitHub 项目..."
          />
        </label>

        <button
          type="button"
          className={`btn ${searchAllEditions ? 'btn-active' : ''}`}
          onClick={() => setSearchAllEditions((v) => !v)}
        >
          {searchAllEditions ? '跨期检索：开' : '仅搜本期'}
        </button>

        <select
          className="edition-select"
          value={selectedEditionId}
          onChange={(e) => {
            setSelectedEditionId(e.target.value);
            setSearchAllEditions(false);
          }}
          disabled={!index || index.editions.length === 0}
        >
          {index && index.editions.length > 0 ? (
            index.editions.map((ed) => (
              <option key={ed.id} value={ed.id}>
                {ed.date} {ed.slotLabel} ({ed.itemCount}条)
              </option>
            ))
          ) : (
            <option value="">暂无已发布期数</option>
          )}
        </select>
      </div>

      <nav className="tabs" aria-label="资讯分类">
        {TAB_LIST.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`tab-pill ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            {tab.id === 'saved' && bookmarks.count > 0 ? ` (${bookmarks.count})` : ''}
          </button>
        ))}
      </nav>

      {currentEdition && !searchAllEditions && activeTab !== 'saved' && (
        <section className="lead-banner">
          <div className="lead-meta">
            <strong>
              {currentEdition.date} · {currentEdition.slotLabel}
            </strong>
            <span>扫描 {currentEdition.stats.scannedCount} 条动态</span>
            <span>精选 {currentEdition.stats.selectedCount} 条</span>
          </div>
          <p>{currentEdition.leadSummary}</p>
        </section>
      )}

      {loading ? (
        <div className="empty-state">正在加载 AI 情报归档...</div>
      ) : !index || index.editions.length === 0 ? (
        <div className="empty-state">
          <h3>还没有归档数据</h3>
          <p>
            运行一次 <code>npm run digest</code> 或在 GitHub Actions 点击 <strong>Run workflow</strong>{' '}
            后，每期日报会自动归档并展示在这里。
          </p>
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="empty-state">当前筛选条件下暂无匹配条目，试试切换分类或清空搜索词。</div>
      ) : (
        <main className="cards-grid">
          {displayedItems.map((item) => {
            const meta = CATEGORY_META[item.category];
            const isBookmarked = bookmarks.has(item.id);
            const isRead = readMarks.has(item.id);
            const noteLabel =
              item.category === 'deals'
                ? '🎁 羊毛提示'
                : item.category === 'papers'
                ? '💡 核心 Idea'
                : '📌 看点';

            const cleanedNote = item.actionNote
              ? item.actionNote.replace(/^(核心\s*Idea|羊毛提示|看点)[：:\s]+/i, '').trim()
              : '';

            return (
              <article key={item.id} className={`card ${isRead ? 'card-read' : ''}`}>
                <div>
                  <div className="card-badges">
                    {item.isHotDeal && <span className="badge badge-hot">🔥 限时高优</span>}
                    <span className="badge" style={{ color: meta.accent }}>
                      {meta.emoji} {meta.shortLabel}
                    </span>
                    <span className="badge">{item.source}</span>
                    {item.editionLabel && <span className="badge">{item.editionLabel}</span>}
                  </div>
                  <h2 className="card-title">
                    <a href={item.url} target="_blank" rel="noreferrer">
                      {item.title}
                    </a>
                  </h2>
                  <p className="card-summary">{item.summary}</p>
                  {cleanedNote && (
                    <div className="card-note" style={{ borderLeftColor: meta.accent }}>
                      <strong>{noteLabel}：</strong>
                      {cleanedNote}
                    </div>
                  )}
                </div>

                <div className="card-footer">
                  <div className="card-links">
                    <a href={item.url} target="_blank" rel="noreferrer">
                      原文 <ExternalLink size={13} />
                    </a>
                    {item.codeUrl && (
                      <a href={item.codeUrl} target="_blank" rel="noreferrer">
                        代码 <Code2 size={13} />
                      </a>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className={`icon-btn ${isRead ? 'active' : ''}`}
                      onClick={() => readMarks.toggle(item.id)}
                      title="标记已读"
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      className={`icon-btn ${isBookmarked ? 'active' : ''}`}
                      onClick={() => bookmarks.toggle(item.id)}
                      title="收藏到本地"
                    >
                      <Bookmark size={13} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </main>
      )}
    </div>
  );
}
