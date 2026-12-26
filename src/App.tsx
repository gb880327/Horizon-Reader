import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowUpNarrowWide,
  Bookmark,
  FolderOpen,
  Moon,
  RefreshCw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { DirectoryConfig, ListSummariesResponse, SummaryDetail, SummaryItem } from './types';
import { formatFileSize, getTagColorClass, loadLocalSet, saveLocalSet } from './lib/format';
import { ArticleReader } from './components/ArticleReader';
import { DirectoryManager } from './components/DirectoryManager';

type NavView = 'all' | 'starred' | 'unread' | 'manage';

const READ_STORAGE_KEY = 'horizon_reader_read_ids_v1';
const STAR_STORAGE_KEY = 'horizon_reader_starred_ids_v1';
const THEME_STORAGE_KEY = 'horizon_reader_theme_v1';

function readInitialUrlState(): { view: NavView; docPath: string | null } {
  const params = new URLSearchParams(window.location.search);
  const rawView = params.get('view');
  const doc = params.get('doc');
  const view: NavView =
    rawView === 'starred' || rawView === 'unread' || rawView === 'manage' ? rawView : 'all';
  return { view, docPath: doc && doc.trim() ? doc : null };
}

function getInitialDarkMode(): boolean {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // ignore storage errors
  }
  return false;
}

export default function App() {
  const initialState = useMemo(() => readInitialUrlState(), []);
  const [activeView, setActiveView] = useState<NavView>(initialState.view);
  const [selectedDocPath, setSelectedDocPath] = useState<string | null>(initialState.docPath);
  const [darkMode, setDarkMode] = useState<boolean>(getInitialDarkMode);

  const [config, setConfig] = useState<DirectoryConfig | null>(null);
  const [items, setItems] = useState<SummaryItem[]>([]);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [listError, setListError] = useState<string | null>(null);

  const [detail, setDetail] = useState<SummaryDetail | null>(null);
  const [loadingDoc, setLoadingDoc] = useState<boolean>(false);
  const [docError, setDocError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');

  const [readIds, setReadIds] = useState<Set<string>>(() => loadLocalSet(READ_STORAGE_KEY));
  const [starredIds, setStarredIds] = useState<Set<string>>(() => loadLocalSet(STAR_STORAGE_KEY));
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Sync Tailwind v4 class-based dark mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Debounce search query
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Browser back/forward navigation support
  useEffect(() => {
    const onPopState = () => {
      const next = readInitialUrlState();
      setActiveView(next.view);
      setSelectedDocPath(next.docPath);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const pushUrlState = useCallback((view: NavView, docPath: string | null) => {
    const params = new URLSearchParams();
    if (view !== 'all') params.set('view', view);
    if (docPath) params.set('doc', docPath);
    const qs = params.toString();
    const target = qs ? `?${qs}` : window.location.pathname;
    window.history.pushState(null, '', target);
  }, []);

  const fetchSummaries = useCallback(
    async (opts?: { silent?: boolean; notifyOnDone?: boolean }) => {
      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoadingList(true);
      }
      setListError(null);

      try {
        const params = new URLSearchParams();
        params.set('sort', sortOrder);
        if (debouncedQuery) params.set('q', debouncedQuery);
        const res = await fetch(`/api/summaries?${params.toString()}`);
        if (!res.ok) {
          throw new Error('加载简报列表失败');
        }
        const data = (await res.json()) as ListSummariesResponse;
        setConfig(data.config);
        setItems(data.items);
        if (opts?.notifyOnDone) {
          notify(`已刷新目录，共 ${data.config.fileCount} 篇文档`);
        }
      } catch (err) {
        setListError(err instanceof Error ? err.message : '无法连接本地文件服务');
      } finally {
        setLoadingList(false);
        setRefreshing(false);
      }
    },
    [debouncedQuery, sortOrder, notify]
  );

  useEffect(() => {
    fetchSummaries();
  }, [fetchSummaries]);

  const markAsRead = useCallback((id: string) => {
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveLocalSet(READ_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const toggleRead = useCallback((id: string) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveLocalSet(READ_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const toggleStar = useCallback((id: string) => {
    setStarredIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveLocalSet(STAR_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const fetchDocument = useCallback(
    async (relativePath: string) => {
      setLoadingDoc(true);
      setDocError(null);
      try {
        const res = await fetch(`/api/summaries/doc?path=${encodeURIComponent(relativePath)}`);
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error ?? '读取文档失败');
        }
        const data = (await res.json()) as SummaryDetail;
        setDetail(data);
        markAsRead(data.item.id);
      } catch (err) {
        setDetail(null);
        setDocError(err instanceof Error ? err.message : '无法读取该 Markdown 文件');
      } finally {
        setLoadingDoc(false);
      }
    },
    [markAsRead]
  );

  useEffect(() => {
    if (selectedDocPath) {
      fetchDocument(selectedDocPath);
    } else {
      setDetail(null);
      setDocError(null);
    }
  }, [selectedDocPath, fetchDocument]);

  const handleNavChange = (view: NavView) => {
    setActiveView(view);
    setSelectedDocPath(null);
    setSelectedMonth('all');
    pushUrlState(view, null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenDoc = (relativePath: string) => {
    setSelectedDocPath(relativePath);
    pushUrlState(activeView, relativePath);
  };

  const handleBackToList = () => {
    setSelectedDocPath(null);
    pushUrlState(activeView, null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleRefresh = async () => {
    await fetchSummaries({ silent: true, notifyOnDone: true });
    if (selectedDocPath) {
      await fetchDocument(selectedDocPath);
    }
  };

  const handleSaveContent = async (relativePath: string, nextRaw: string): Promise<boolean> => {
    try {
      const res = await fetch('/api/summaries/doc', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: relativePath, content: nextRaw }),
      });
      const payload = (await res.json().catch(() => ({}))) as SummaryDetail & { error?: string };
      if (!res.ok) {
        notify(payload.error ?? '保存失败');
        return false;
      }
      setDetail(payload);
      await fetchSummaries({ silent: true });
      notify('已保存修改至本地文件');
      return true;
    } catch {
      notify('网络错误，保存失败');
      return false;
    }
  };

  const handleCreateFile = async (
    filename: string,
    content: string,
    overwrite: boolean
  ): Promise<boolean> => {
    try {
      const res = await fetch('/api/summaries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename, content, overwrite }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string; item?: SummaryItem };
      if (!res.ok) {
        notify(payload.error ?? '创建失败');
        return false;
      }
      await fetchSummaries({ silent: true });
      notify(`已保存 ${payload.item?.filename ?? filename}`);
      return true;
    } catch {
      notify('写入文件失败');
      return false;
    }
  };

  const handleDeleteFile = async (relativePath: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/summaries/doc?path=${encodeURIComponent(relativePath)}`, {
        method: 'DELETE',
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        notify(payload.error ?? '删除失败');
        return false;
      }
      if (selectedDocPath === relativePath) {
        setSelectedDocPath(null);
        pushUrlState(activeView, null);
      }
      await fetchSummaries({ silent: true });
      notify(`已删除 ${relativePath}`);
      return true;
    } catch {
      notify('删除失败，请重试');
      return false;
    }
  };

  const availableMonths = useMemo(() => {
    const months: string[] = [];
    for (const item of items) {
      if (!months.includes(item.yearMonth)) {
        months.push(item.yearMonth);
      }
    }
    return months;
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (activeView === 'starred' && !starredIds.has(item.id)) return false;
      if (activeView === 'unread' && readIds.has(item.id)) return false;
      if (selectedMonth !== 'all' && item.yearMonth !== selectedMonth) return false;
      return true;
    });
  }, [items, activeView, starredIds, readIds, selectedMonth]);

  // Lead issue prominence only on clean default view
  const showLeadIssue =
    activeView === 'all' &&
    sortOrder === 'desc' &&
    !debouncedQuery &&
    selectedMonth === 'all' &&
    filteredItems.length > 0;

  const leadItem = showLeadIssue ? filteredItems[0] : null;
  const archiveItems = showLeadIssue ? filteredItems.slice(1) : filteredItems;

  const groupedByMonth = useMemo(() => {
    const groups: { yearMonth: string; items: SummaryItem[] }[] = [];
    for (const item of archiveItems) {
      const existing = groups.find((g) => g.yearMonth === item.yearMonth);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.push({ yearMonth: item.yearMonth, items: [item] });
      }
    }
    return groups;
  }, [archiveItems]);

  const { prevItem, nextItem } = useMemo(() => {
    if (!selectedDocPath) return { prevItem: null, nextItem: null };
    const idx = items.findIndex((i) => i.relativePath === selectedDocPath);
    if (idx === -1) return { prevItem: null, nextItem: null };
    return {
      prevItem: idx > 0 ? items[idx - 1] : null,
      nextItem: idx < items.length - 1 ? items[idx + 1] : null,
    };
  }, [items, selectedDocPath]);

  const unreadCount = useMemo(
    () => items.filter((item) => !readIds.has(item.id)).length,
    [items, readIds]
  );

  const navItems: { id: NavView; label: string }[] = [
    { id: 'all', label: '日报列表' },
    { id: 'starred', label: '已收藏' },
    { id: 'unread', label: '未读' },
    { id: 'manage', label: '目录管理' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4] text-[#1C1917] dark:bg-[#0F1115] dark:text-[#F2EFE9] transition-colors duration-150">
      {/* Subtle top Horizon sunrise-to-lapis ribbon */}
      <div
        className="h-[3px] w-full bg-gradient-to-r from-[#1E3A8A] via-[#0F766E] to-[#D97706] shrink-0"
        aria-hidden="true"
      />

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#FAF8F4]/92 dark:bg-[#0F1115]/92 backdrop-blur-md border-b border-[#E3DDD2] dark:border-[#232730]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleNavChange('all')}
            className="font-serif text-[23px] font-medium tracking-[-0.025em] text-[#1E3A8A] dark:text-[#93C5FD] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded"
          >
            Horizon
          </button>

          {/* Zone 2: 4 clean single-line text navigation links */}
          <nav
            aria-label="主导航"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((nav) => {
              const isActive = activeView === nav.id && !selectedDocPath;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => handleNavChange(nav.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'text-[#1E3A8A] dark:text-[#93C5FD]'
                      : 'text-[#645E56] hover:text-[#1E3A8A] dark:text-[#A1A6B0] dark:hover:text-[#F5F2EC]'
                  }`}
                >
                  {nav.label}
                  {isActive ? (
                    <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-gradient-to-r from-[#1E3A8A] via-[#0F766E] to-[#D97706]" />
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] rounded-md shadow-xs transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              刷新目录
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="移动端导航"
          className="md:hidden flex items-center gap-5 px-5 py-2.5 border-t border-[#EAE5DC] dark:border-[#24221F] overflow-x-auto text-xs font-medium"
        >
          {navItems.map((nav) => {
            const isActive = activeView === nav.id && !selectedDocPath;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => handleNavChange(nav.id)}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                  isActive
                    ? 'text-[#1E3A8A] dark:text-[#93C5FD] border-b border-[#1E3A8A] dark:border-[#93C5FD]'
                    : 'text-[#6B655D] dark:text-[#A8A29E]'
                }`}
              >
                {nav.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-10 sm:py-12">
        {selectedDocPath ? (
          loadingDoc ? (
            <div className="py-16 space-y-5 max-w-[72ch]">
              <div className="h-4 w-36 bg-[#EAE5DC] dark:bg-[#23221F] rounded animate-pulse" />
              <div className="h-10 w-5/6 bg-[#EAE5DC] dark:bg-[#23221F] rounded animate-pulse" />
              <div className="h-4 w-full bg-[#EAE5DC] dark:bg-[#23221F] rounded animate-pulse mt-8" />
              <div className="h-4 w-11/12 bg-[#EAE5DC] dark:bg-[#23221F] rounded animate-pulse" />
              <div className="h-4 w-3/4 bg-[#EAE5DC] dark:bg-[#23221F] rounded animate-pulse" />
            </div>
          ) : docError ? (
            <div className="py-16 max-w-xl space-y-4">
              <h1 className="font-serif text-2xl font-medium text-[#1C1917] dark:text-[#F5F2EC]">
                无法打开文档
              </h1>
              <p className="text-sm text-[#57534E] dark:text-[#B8B2A9]">{docError}</p>
              <button
                type="button"
                onClick={handleBackToList}
                className="px-4 py-2 text-xs font-medium text-[#1C1917] dark:text-[#F2EFE9] border border-[#D6CFC2] dark:border-[#34312C] rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1D1A] transition-colors"
              >
                返回日报列表
              </button>
            </div>
          ) : detail ? (
            <ArticleReader
              detail={detail}
              prevItem={prevItem}
              nextItem={nextItem}
              isStarred={starredIds.has(detail.item.id)}
              isRead={readIds.has(detail.item.id)}
              isWritable={config?.isWritable ?? false}
              onBack={handleBackToList}
              onSelectDoc={handleOpenDoc}
              onToggleStar={toggleStar}
              onToggleRead={toggleRead}
              onSaveContent={handleSaveContent}
              onDelete={handleDeleteFile}
              onNotify={notify}
            />
          ) : null
        ) : activeView === 'manage' && config ? (
          <DirectoryManager
            config={config}
            items={items}
            onOpenDoc={handleOpenDoc}
            onCreateFile={handleCreateFile}
            onDeleteFile={handleDeleteFile}
            onNotify={notify}
          />
        ) : (
          <div>
            {/* Editorial masthead with subtle Horizon sunrise-sky atmospheric wash */}
            <section className="relative overflow-hidden rounded-xl border border-[#E2DDD4] dark:border-[#232934] bg-gradient-to-br from-[#F0F5FC] via-[#FAF8F4] to-[#FEF6E8] dark:from-[#141B29] dark:via-[#12151C] dark:to-[#1D1912] px-6 py-8 sm:px-9 sm:py-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="relative z-10">
                <h1 className="font-serif text-[clamp(2rem,3.6vw,2.75rem)] font-medium leading-[1.15] tracking-[-0.02em] text-[#172554] dark:text-[#F0F6FF]">
                  {activeView === 'starred'
                    ? '已收藏简报'
                    : activeView === 'unread'
                      ? '未读简报'
                      : '新闻简报归档'}
                </h1>
                {config ? (
                  <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-[#57534E] dark:text-[#A1A6B0] tabular-nums">
                    <span className="font-mono break-all text-[#334155] dark:text-[#CBD5E1]">
                      {config.activeDir}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#0F766E] dark:text-[#5EEAD4] font-medium">
                      共 {config.fileCount} 篇
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        unreadCount > 0
                          ? 'text-[#B45309] dark:text-[#FCD34D] font-medium'
                          : 'text-[#57534E] dark:text-[#A1A6B0]'
                      }
                    >
                      未读 {unreadCount} 篇
                    </span>
                    {!config.isEnvConfigured ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => handleNavChange('manage')}
                          className="text-[#1D4ED8] dark:text-[#93C5FD] underline underline-offset-4 decoration-[#1D4ED8]/35 hover:decoration-[#1D4ED8] whitespace-nowrap"
                        >
                          当前为默认示例目录，点击配置环境变量
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Quiet theme toggle utility */}
              <div className="relative z-10 flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setDarkMode((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] bg-white/80 dark:bg-[#1A1F2B]/80 border border-[#D8DDE6] dark:border-[#2C3442] rounded-md hover:text-[#1E3A8A] dark:hover:text-[#93C5FD] hover:border-[#93C5FD]/60 transition-colors whitespace-nowrap shrink-0"
                  aria-label={darkMode ? '切换浅色纸面模式' : '切换深色阅读模式'}
                >
                  {darkMode ? (
                    <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  )}
                  {darkMode ? '浅色纸面' : '深色阅读'}
                </button>
              </div>
            </section>

            {/* Search, Month filter & Chronological sort toolbar */}
            <section className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EAE5DC] dark:border-[#24221F]">
              <div className="relative flex-1 max-w-md">
                <Search
                  className="w-4 h-4 text-[#78716C] dark:text-[#8E887E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="搜索标题、正文关键词或标签…"
                  aria-label="搜索简报"
                  className="w-full pl-9 pr-8 py-2 text-sm bg-[#FFFFFF] dark:bg-[#181715] border border-[#DDD6C9] dark:border-[#2E2C27] rounded-md text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-[#9A938A] dark:placeholder:text-[#78716C] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] dark:focus:ring-[#93C5FD]"
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    aria-label="清空搜索"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#1C1917] dark:hover:text-[#F5F2EC]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {availableMonths.length > 1 ? (
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    aria-label="按月份筛选"
                    className="px-3 py-2 text-xs font-medium bg-[#FFFFFF] dark:bg-[#181715] border border-[#DDD6C9] dark:border-[#2E2C27] rounded-md text-[#44403C] dark:text-[#D6D3CD] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] dark:focus:ring-[#93C5FD]"
                  >
                    <option value="all">全部月份</option>
                    {availableMonths.map((ym) => (
                      <option key={ym} value={ym}>
                        {ym}
                      </option>
                    ))}
                  </select>
                ) : null}

                <button
                  type="button"
                  onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#44403C] dark:text-[#D6D3CD] border border-[#DDD6C9] dark:border-[#2E2C27] bg-[#FFFFFF] dark:bg-[#181715] rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#23221F] transition-colors whitespace-nowrap shrink-0"
                >
                  {sortOrder === 'desc' ? (
                    <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                  )}
                  {sortOrder === 'desc' ? '最新优先' : '最早优先'}
                </button>
              </div>
            </section>

            {/* Directory warning / list states */}
            {listError ? (
              <div className="py-16 text-center space-y-3">
                <p className="text-sm text-[#991B1B] dark:text-[#FCA5A5]">{listError}</p>
                <button
                  type="button"
                  onClick={() => fetchSummaries()}
                  className="px-4 py-2 text-xs font-medium border border-[#D6CFC2] dark:border-[#34312C] rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1D1A]"
                >
                  重试
                </button>
              </div>
            ) : loadingList ? (
              <div className="py-10 space-y-8">
                {[1, 2, 3].map((k) => (
                  <div
                    key={k}
                    className="pb-8 border-b border-[#EAE5DC] dark:border-[#24221F] space-y-3"
                  >
                    <div className="h-3.5 w-44 bg-[#EAE5DC] dark:bg-[#23221F] rounded animate-pulse" />
                    <div className="h-7 w-2/3 bg-[#EAE5DC] dark:bg-[#23221F] rounded animate-pulse" />
                    <div className="h-4 w-5/6 bg-[#EAE5DC] dark:bg-[#23221F] rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : config && !config.isReadable ? (
              <div className="py-16 max-w-xl space-y-4">
                <div className="inline-flex items-center gap-2 text-sm font-medium text-[#1C1917] dark:text-[#F5F2EC]">
                  <FolderOpen className="w-4 h-4" />
                  <span>无法读取指定的摘要目录</span>
                </div>
                <p className="text-sm leading-relaxed text-[#57534E] dark:text-[#B8B2A9]">
                  {config.errorMessage}
                </p>
                <button
                  type="button"
                  onClick={() => handleNavChange('manage')}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] rounded-md transition-colors"
                >
                  前往目录管理查看配置
                </button>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-20 text-center space-y-3">
                <p className="font-serif text-xl text-[#1C1917] dark:text-[#F5F2EC]">
                  {debouncedQuery
                    ? '未找到匹配的简报内容'
                    : activeView === 'starred'
                      ? '还没有收藏的简报'
                      : activeView === 'unread'
                        ? '所有简报都已读完'
                        : '目录中暂无 Markdown 摘要文件'}
                </p>
                <p className="text-sm text-[#78716C] dark:text-[#A8A29E]">
                  {debouncedQuery
                    ? '尝试更换关键词，或清空搜索查看全部文档。'
                    : '可以在「目录管理」中导入 .md 文件，或确认 HORIZON_SUMMARIES_DIR 配置。'}
                </p>
                {debouncedQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    className="mt-2 px-4 py-2 text-xs font-medium border border-[#D6CFC2] dark:border-[#34312C] rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1D1A]"
                  >
                    清空搜索条件
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-12 pt-8">
                {/* Lead Story (Most Recent Edition) */}
                {leadItem ? (
                  <article className="relative rounded-xl border border-[#DCE4F0] dark:border-[#243044] bg-[#FFFFFF] dark:bg-[#141820] overflow-hidden">
                    <div
                      className="h-[3px] w-full bg-gradient-to-r from-[#1D4ED8] via-[#0F766E] to-[#F59E0B]"
                      aria-hidden="true"
                    />
                    <div className="p-6 sm:p-8 flex items-start justify-between gap-6">
                      <div className="min-w-0 flex-1 max-w-3xl">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                          <span className="font-semibold text-[#B45309] dark:text-[#FCD34D]">
                            最新一期
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[#1E3A8A] dark:text-[#93C5FD]">
                            {leadItem.dateDisplay}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>约 {leadItem.readingMinutes} 分钟</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              readIds.has(leadItem.id)
                                ? 'text-[#0F766E] dark:text-[#5EEAD4]'
                                : 'text-[#B45309] dark:text-[#FBBF24] font-medium'
                            }
                          >
                            {readIds.has(leadItem.id) ? '已读' : '未读'}
                          </span>
                          {leadItem.tags.map((tag, idx) => (
                            <span key={tag} className="inline-flex items-center gap-x-2.5">
                              {idx === 0 ? <span aria-hidden="true">·</span> : null}
                              <span className={`font-medium ${getTagColorClass(tag)}`}>{tag}</span>
                              {idx < leadItem.tags.length - 1 ? (
                                <span aria-hidden="true" className="text-[#CBD5E1] dark:text-[#475569]">
                                  /
                                </span>
                              ) : null}
                            </span>
                          ))}
                        </div>

                        <h2 className="mt-3.5">
                          <button
                            type="button"
                            onClick={() => handleOpenDoc(leadItem.relativePath)}
                            className="text-left font-serif text-[clamp(1.65rem,2.9vw,2.2rem)] font-medium leading-[1.24] tracking-[-0.015em] text-[#172554] dark:text-[#F1F5F9] hover:text-[#1D4ED8] dark:hover:text-[#93C5FD] transition-colors"
                          >
                            {leadItem.title}
                          </button>
                        </h2>

                        <p className="mt-3.5 text-[15px] leading-relaxed text-[#475569] dark:text-[#B0B8C5] line-clamp-3">
                          {leadItem.excerpt}
                        </p>

                        <div className="mt-6 flex flex-wrap items-center gap-5">
                          <button
                            type="button"
                            onClick={() => handleOpenDoc(leadItem.relativePath)}
                            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            进入阅读
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono text-xs text-[#64748B] dark:text-[#7E8796] tabular-nums">
                            {leadItem.filename} · {formatFileSize(leadItem.sizeBytes)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleStar(leadItem.id)}
                        aria-label={starredIds.has(leadItem.id) ? '取消收藏' : '收藏此简报'}
                        className="p-2 text-[#78716C] hover:text-[#B45309] dark:text-[#94A3B8] dark:hover:text-[#FCD34D] transition-colors shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]"
                      >
                        <Bookmark
                          className={`w-4 h-4 ${
                            starredIds.has(leadItem.id)
                              ? 'fill-[#D97706] text-[#B45309] dark:fill-[#FBBF24] dark:text-[#FBBF24]'
                              : ''
                          }`}
                        />
                      </button>
                    </div>
                  </article>
                ) : null}

                {/* Chronological Month Groups */}
                {groupedByMonth.map((group) => (
                  <section key={group.yearMonth} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-[#1E3A8A]/20 dark:border-[#93C5FD]/20">
                      <h2 className="font-serif text-base font-medium text-[#1E3A8A] dark:text-[#93C5FD]">
                        {group.yearMonth}
                      </h2>
                      <span className="font-mono text-xs text-[#0F766E] dark:text-[#5EEAD4] tabular-nums">
                        {group.items.length} 篇
                      </span>
                    </div>

                    <ul className="divide-y divide-[#EAE5DC] dark:divide-[#20242D]">
                      {group.items.map((item) => {
                        const isRead = readIds.has(item.id);
                        const isStarred = starredIds.has(item.id);
                        return (
                          <li
                            key={item.id}
                            className="py-6 px-3 -mx-3 rounded-lg hover:bg-[#F3F6FB]/75 dark:hover:bg-[#151A24] transition-colors grid grid-cols-1 md:grid-cols-[124px_minmax(0,1fr)_auto] gap-3 md:gap-8 items-start"
                          >
                            {/* Date column (tabular monospace) */}
                            <div className="md:pt-1 flex md:flex-col items-baseline gap-2 md:gap-1 font-mono tabular-nums">
                              <span
                                className={`text-sm font-medium ${
                                  isRead
                                    ? 'text-[#64748B] dark:text-[#94A3B8]'
                                    : 'text-[#1E3A8A] dark:text-[#93C5FD]'
                                }`}
                              >
                                {item.dateDisplay}
                              </span>
                              <span
                                className={`font-sans text-xs ${
                                  isRead
                                    ? 'text-[#0F766E] dark:text-[#5EEAD4]'
                                    : 'text-[#B45309] dark:text-[#FBBF24] font-medium'
                                }`}
                              >
                                {isRead ? '已读' : '未读'}
                              </span>
                            </div>

                            {/* Content column */}
                            <div className="min-w-0 max-w-2xl">
                              <h3 className="leading-snug">
                                <button
                                  type="button"
                                  onClick={() => handleOpenDoc(item.relativePath)}
                                  className={`text-left font-serif text-xl font-medium tracking-[-0.01em] transition-colors ${
                                    isRead
                                      ? 'text-[#475569] dark:text-[#A1A6B0] hover:text-[#1D4ED8] dark:hover:text-[#93C5FD]'
                                      : 'text-[#172554] dark:text-[#F5F7FA] hover:text-[#1D4ED8] dark:hover:text-[#93C5FD]'
                                  }`}
                                >
                                  {item.title}
                                </button>
                              </h3>

                              <p className="mt-2 text-sm leading-relaxed text-[#57534E] dark:text-[#A1A6B0] line-clamp-2">
                                {item.matchSnippet ?? item.excerpt}
                              </p>

                              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#78716C] dark:text-[#88909E] tabular-nums">
                                <span className="font-mono">{item.filename}</span>
                                <span aria-hidden="true">·</span>
                                <span>约 {item.readingMinutes} 分钟</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatFileSize(item.sizeBytes)}</span>
                                {item.tags.map((tag, idx) => (
                                  <span key={tag} className="inline-flex items-center gap-x-2">
                                    {idx === 0 ? <span aria-hidden="true">·</span> : null}
                                    <span className={`font-medium ${getTagColorClass(tag)}`}>
                                      {tag}
                                    </span>
                                    {idx < item.tags.length - 1 ? (
                                      <span aria-hidden="true" className="text-[#CBD5E1] dark:text-[#475569]">
                                        /
                                      </span>
                                    ) : null}
                                  </span>
                                ))}
                              </div>
                            </div>

                            {/* Bookmark action */}
                            <div className="md:pt-1 flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleStar(item.id)}
                                aria-label={isStarred ? '取消收藏' : '收藏此简报'}
                                className="p-2 text-[#78716C] hover:text-[#B45309] dark:text-[#88909E] dark:hover:text-[#FCD34D] transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]"
                              >
                                <Bookmark
                                  className={`w-4 h-4 ${
                                    isStarred
                                      ? 'fill-[#D97706] text-[#B45309] dark:fill-[#FBBF24] dark:text-[#FBBF24]'
                                      : ''
                                  }`}
                                />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Quiet footer */}
      <footer className="no-print border-t border-[#E5E0D8] dark:border-[#292825] mt-16">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#78716C] dark:text-[#8E887E]">
          <span>Horizon Reader · 本地 Markdown 简报阅读与归档工具</span>
          <a
            href="https://github.com/Thysrael/Horizon"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#1C1917] dark:hover:text-[#F5F2EC] transition-colors underline underline-offset-4 decoration-[#D6CFC2] dark:decoration-[#34312C]"
          >
            Thysrael/Horizon
          </a>
        </div>
      </footer>

      {/* Subtle transient toast notification */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-6 right-6 z-50 px-4 py-2.5 bg-[#1C1917] dark:bg-[#F2EFE9] text-[#F9F7F3] dark:text-[#111110] text-xs font-medium rounded-md shadow-lg"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
