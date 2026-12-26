import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileCode2,
  Printer,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { SummaryDetail, SummaryItem } from '../types';
import { formatFileSize, getTagColorClass } from '../lib/format';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ConfirmModal } from './ConfirmModal';

interface ArticleReaderProps {
  detail: SummaryDetail;
  prevItem: SummaryItem | null;
  nextItem: SummaryItem | null;
  isStarred: boolean;
  isRead: boolean;
  isWritable: boolean;
  onBack: () => void;
  onSelectDoc: (relativePath: string) => void;
  onToggleStar: (id: string) => void;
  onToggleRead: (id: string) => void;
  onSaveContent: (relativePath: string, nextRaw: string) => Promise<boolean>;
  onDelete: (relativePath: string) => Promise<boolean>;
  onNotify: (message: string) => void;
}

type ReaderMode = 'rendered' | 'raw' | 'edit';

export function ArticleReader({
  detail,
  prevItem,
  nextItem,
  isStarred,
  isRead,
  isWritable,
  onBack,
  onSelectDoc,
  onToggleStar,
  onToggleRead,
  onSaveContent,
  onDelete,
  onNotify,
}: ArticleReaderProps) {
  const [mode, setMode] = useState<ReaderMode>('rendered');
  const [draft, setDraft] = useState(detail.raw);
  const [saving, setSaving] = useState(false);
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeHeadingId, setActiveHeadingId] = useState<string>('');

  useEffect(() => {
    setDraft(detail.raw);
    setMode('rendered');
    setActiveHeadingId('');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [detail.item.id, detail.raw]);

  // Avoid showing a duplicate H1 right under the editorial headline
  const { renderBody, tocHeadings } = useMemo(() => {
    const trimmed = detail.body.trimStart();
    const lines = trimmed.split('\n');
    const firstLine = lines[0]?.trim() ?? '';
    const match = firstLine.match(/^#\s+(.+?)\s*#*$/);
    const normalizedTitle = detail.item.title.trim().toLowerCase();
    const firstHeadingText = match
      ? match[1].replace(/[*_`~]/g, '').trim().toLowerCase()
      : '';

    const shouldStripFirstH1 = Boolean(match && firstHeadingText === normalizedTitle);
    const bodyWithoutDup = shouldStripFirstH1
      ? lines.slice(1).join('\n').replace(/^\n+/, '')
      : detail.body;

    const filteredHeadings = shouldStripFirstH1
      ? detail.headings.filter((h, idx) => !(idx === 0 && h.level === 1))
      : detail.headings;

    return {
      renderBody: bodyWithoutDup,
      tocHeadings: filteredHeadings,
    };
  }, [detail.body, detail.headings, detail.item.title]);

  useEffect(() => {
    const onScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setScrollProgress(0);
        return;
      }
      const next = Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100));
      setScrollProgress(next);

      if (mode === 'rendered' && tocHeadings.length > 0) {
        let current = tocHeadings[0].id;
        for (const h of tocHeadings) {
          const el = document.getElementById(h.id);
          if (el) {
            const rect = el.getBoundingClientRect();
            if (rect.top <= 130) {
              current = h.id;
            }
          }
        }
        setActiveHeadingId(current);
      }
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [mode, tocHeadings]);

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(detail.raw);
      setCopiedRaw(true);
      onNotify('已复制 Markdown 原文到剪贴板');
      window.setTimeout(() => setCopiedRaw(false), 1800);
    } catch {
      onNotify('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const handleSaveEdit = async () => {
    setSaving(true);
    const ok = await onSaveContent(detail.item.relativePath, draft);
    setSaving(false);
    if (ok) {
      setMode('rendered');
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    const ok = await onDelete(detail.item.relativePath);
    setDeleting(false);
    if (ok) {
      setDeleteModalOpen(false);
    }
  };

  const downloadHref = `/api/summaries/download?path=${encodeURIComponent(detail.item.relativePath)}`;
  const dateSourceLabel =
    detail.item.dateSource === 'filename'
      ? '文件名日期'
      : detail.item.dateSource === 'frontmatter'
        ? '文档元数据'
        : '文件修改时间';

  return (
    <div className="relative">
      {/* Hairline reading depth progress indicator */}
      <div
        className="no-print fixed top-0 left-0 right-0 h-[3px] z-40 pointer-events-none bg-transparent"
        aria-hidden="true"
      >
        <div
          className="h-full bg-gradient-to-r from-[#1D4ED8] via-[#0F766E] to-[#F59E0B] transition-transform duration-100 origin-left"
          style={{ transform: `scaleX(${scrollProgress / 100})` }}
        />
      </div>

      {/* Back link & concise mode toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E5E0D8] dark:border-[#292825]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#F5F2EC] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded"
        >
          <ArrowLeft className="w-4 h-4" />
          返回日报列表
        </button>

        <div className="flex items-center gap-1 p-1 bg-[#EFECE6] dark:bg-[#1C1B19] rounded-lg">
          <button
            type="button"
            onClick={() => setMode('rendered')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'rendered'
                ? 'bg-[#FFFFFF] dark:bg-[#2B2926] text-[#1C1917] dark:text-[#F5F2EC] shadow-sm'
                : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EC]'
            }`}
          >
            排版阅读
          </button>
          <button
            type="button"
            onClick={() => setMode('raw')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'raw'
                ? 'bg-[#FFFFFF] dark:bg-[#2B2926] text-[#1C1917] dark:text-[#F5F2EC] shadow-sm'
                : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EC]'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            原文
          </button>
          {isWritable ? (
            <button
              type="button"
              onClick={() => {
                setDraft(detail.raw);
                setMode('edit');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'edit'
                  ? 'bg-[#FFFFFF] dark:bg-[#2B2926] text-[#1C1917] dark:text-[#F5F2EC] shadow-sm'
                  : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EC]'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              编辑
            </button>
          ) : null}
        </div>
      </div>

      {/* Asymmetric two-column editorial reading layout */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_272px] gap-12 lg:gap-14 items-start">
        <article className="min-w-0 max-w-[72ch]">
          {/* Quiet tinted editorial header */}
          <header className="p-6 sm:p-7 rounded-xl border border-[#E2DDD4] dark:border-[#232934] bg-gradient-to-br from-[#F0F5FC] via-[#FAF8F4] to-[#FEF6E8] dark:from-[#141B29] dark:via-[#12151C] dark:to-[#1D1912]">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              <span className="font-mono font-medium text-[#1E3A8A] dark:text-[#93C5FD]">
                {detail.item.dateDisplay}
              </span>
              <span aria-hidden="true">·</span>
              <span>约 {detail.item.readingMinutes} 分钟阅读</span>
              <span aria-hidden="true">·</span>
              <span>{detail.item.wordCount.toLocaleString()} 字</span>
              {detail.item.tags.map((tag, idx) => (
                <span key={tag} className="inline-flex items-center gap-x-2.5">
                  {idx === 0 ? <span aria-hidden="true">·</span> : null}
                  <span className={`font-medium ${getTagColorClass(tag)}`}>{tag}</span>
                  {idx < detail.item.tags.length - 1 ? (
                    <span aria-hidden="true" className="text-[#CBD5E1] dark:text-[#475569]">
                      /
                    </span>
                  ) : null}
                </span>
              ))}
            </div>

            <h1 className="mt-4 font-serif text-[clamp(1.85rem,3.4vw,2.6rem)] font-medium leading-[1.2] tracking-[-0.02em] text-[#172554] dark:text-[#F1F5F9]">
              {detail.item.title}
            </h1>

            {detail.frontmatter.summary ? (
              <p className="mt-4 text-base leading-relaxed text-[#475569] dark:text-[#B8C0CC]">
                {detail.frontmatter.summary}
              </p>
            ) : null}
          </header>

          {/* Body content according to active mode */}
          <div className="pt-8">
            {mode === 'rendered' ? (
              <MarkdownRenderer content={renderBody} />
            ) : mode === 'raw' ? (
              <pre className="p-5 bg-[#F2EFE9] dark:bg-[#171614] border border-[#E5E0D8] dark:border-[#2B2925] rounded-lg overflow-x-auto font-mono text-[13px] leading-relaxed text-[#292524] dark:text-[#E7E5E0] whitespace-pre-wrap break-words">
                {detail.raw}
              </pre>
            ) : (
              <div>
                <div className="flex items-center justify-between gap-4 mb-3">
                  <span className="text-xs text-[#78716C] dark:text-[#A8A29E] font-mono truncate">
                    {detail.item.relativePath}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(detail.raw);
                        setMode('rendered');
                      }}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#57534E] dark:text-[#B8B2A9] border border-[#D6CFC2] dark:border-[#34312C] rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#23221F] transition-colors whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" />
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] rounded-md transition-colors whitespace-nowrap disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? '保存中…' : '保存更改'}
                    </button>
                  </div>
                </div>
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={24}
                  aria-label="编辑 Markdown 内容"
                  className="w-full p-4 bg-[#FFFFFF] dark:bg-[#171614] border border-[#D6CFC2] dark:border-[#34312C] rounded-lg font-mono text-[13px] leading-relaxed text-[#1C1917] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] dark:focus:ring-[#93C5FD]"
                />
              </div>
            )}
          </div>

          {/* Sequential previous / next navigation */}
          <nav
            aria-label="前后期导航"
            className="no-print mt-14 pt-8 border-t border-[#E5E0D8] dark:border-[#292825] grid grid-cols-1 sm:grid-cols-2 gap-6"
          >
            <div>
              {prevItem ? (
                <button
                  type="button"
                  onClick={() => onSelectDoc(prevItem.relativePath)}
                  className="group text-left w-full py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#78716C] dark:text-[#A8A29E]">
                    <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
                    上一篇（更新）
                  </span>
                  <div className="mt-1.5 font-serif text-base font-medium text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#1E3A8A] dark:group-hover:text-[#93C5FD] transition-colors line-clamp-2">
                    {prevItem.title}
                  </div>
                  <div className="mt-1 font-mono text-xs text-[#78716C] dark:text-[#8E887E] tabular-nums">
                    {prevItem.dateDisplay}
                  </div>
                </button>
              ) : null}
            </div>

            <div className="sm:text-right">
              {nextItem ? (
                <button
                  type="button"
                  onClick={() => onSelectDoc(nextItem.relativePath)}
                  className="group sm:text-right w-full py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#78716C] dark:text-[#A8A29E]">
                    下一篇（更早）
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                  <div className="mt-1.5 font-serif text-base font-medium text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#1E3A8A] dark:group-hover:text-[#93C5FD] transition-colors line-clamp-2">
                    {nextItem.title}
                  </div>
                  <div className="mt-1 font-mono text-xs text-[#78716C] dark:text-[#8E887E] tabular-nums">
                    {nextItem.dateDisplay}
                  </div>
                </button>
              ) : null}
            </div>
          </nav>
        </article>

        {/* Sticky right margin rail: outline TOC + metadata + actions */}
        <aside className="no-print lg:sticky lg:top-24 space-y-8 border-t lg:border-t-0 lg:border-l border-[#E5E0D8] dark:border-[#292825] pt-8 lg:pt-0 lg:pl-7">
          {/* Quick Actions */}
          <div>
            <h2 className="text-xs font-medium text-[#78716C] dark:text-[#A8A29E] mb-3">
              文档操作
            </h2>
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => onToggleStar(detail.item.id)}
                className="flex items-center gap-2.5 py-2 px-2.5 -mx-2.5 rounded-md text-sm text-[#44403C] dark:text-[#D6D3CD] hover:bg-[#FEF3C7]/60 dark:hover:bg-[#3B2A12]/40 transition-colors text-left"
              >
                <Bookmark
                  className={`w-4 h-4 shrink-0 ${
                    isStarred
                      ? 'fill-[#D97706] text-[#B45309] dark:fill-[#FBBF24] dark:text-[#FBBF24]'
                      : 'text-[#78716C] dark:text-[#8E887E]'
                  }`}
                />
                <span>{isStarred ? '取消收藏' : '收藏此简报'}</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleRead(detail.item.id)}
                className="flex items-center gap-2.5 py-2 px-2.5 -mx-2.5 rounded-md text-sm text-[#44403C] dark:text-[#D6D3CD] hover:bg-[#EFECE6] dark:hover:bg-[#1E1D1A] transition-colors text-left"
              >
                {isRead ? (
                  <EyeOff className="w-4 h-4 shrink-0 text-[#78716C] dark:text-[#8E887E]" />
                ) : (
                  <Eye className="w-4 h-4 shrink-0 text-[#78716C] dark:text-[#8E887E]" />
                )}
                <span>{isRead ? '标记为未读' : '标记为已读'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="flex items-center gap-2.5 py-2 px-2.5 -mx-2.5 rounded-md text-sm text-[#44403C] dark:text-[#D6D3CD] hover:bg-[#EFECE6] dark:hover:bg-[#1E1D1A] transition-colors text-left"
              >
                {copiedRaw ? (
                  <Check className="w-4 h-4 shrink-0 text-[#14532D] dark:text-[#86EFAC]" />
                ) : (
                  <Copy className="w-4 h-4 shrink-0 text-[#78716C] dark:text-[#8E887E]" />
                )}
                <span>{copiedRaw ? '已复制全文' : '复制 Markdown'}</span>
              </button>

              <a
                href={downloadHref}
                download={detail.item.filename}
                className="flex items-center gap-2.5 py-2 px-2.5 -mx-2.5 rounded-md text-sm text-[#44403C] dark:text-[#D6D3CD] hover:bg-[#EFECE6] dark:hover:bg-[#1E1D1A] transition-colors text-left"
              >
                <Download className="w-4 h-4 shrink-0 text-[#78716C] dark:text-[#8E887E]" />
                <span>下载 .md 文件</span>
              </a>

              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-2.5 py-2 px-2.5 -mx-2.5 rounded-md text-sm text-[#44403C] dark:text-[#D6D3CD] hover:bg-[#EFECE6] dark:hover:bg-[#1E1D1A] transition-colors text-left"
              >
                <Printer className="w-4 h-4 shrink-0 text-[#78716C] dark:text-[#8E887E]" />
                <span>打印 / 导出 PDF</span>
              </button>

              {isWritable ? (
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(true)}
                  className="flex items-center gap-2.5 py-2 px-2.5 -mx-2.5 rounded-md text-sm text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#451A1A]/50 transition-colors text-left"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>删除此文件</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* Outline Table of Contents */}
          {mode === 'rendered' && tocHeadings.length > 0 ? (
            <div className="pt-6 border-t border-[#E5E0D8] dark:border-[#292825]">
              <h2 className="text-xs font-medium text-[#78716C] dark:text-[#A8A29E] mb-3">
                内容目录
              </h2>
              <ul className="space-y-2 text-[13px] leading-snug max-h-[42vh] overflow-y-auto pr-1">
                {tocHeadings.map((h) => {
                  const isActive = activeHeadingId === h.id;
                  const indentClass =
                    h.level <= 2 ? 'pl-0' : h.level === 3 ? 'pl-3.5' : 'pl-6';
                  return (
                    <li key={h.id} className={indentClass}>
                      <a
                        href={`#${h.id}`}
                        className={`block py-0.5 transition-colors line-clamp-2 ${
                          isActive
                            ? 'text-[#1E3A8A] dark:text-[#93C5FD] font-medium'
                            : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EC]'
                        }`}
                      >
                        {h.text}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {/* File Accession Metadata */}
          <div className="pt-6 border-t border-[#E5E0D8] dark:border-[#292825]">
            <h2 className="text-xs font-medium text-[#78716C] dark:text-[#A8A29E] mb-3">
              文件信息
            </h2>
            <dl className="divide-y divide-[#EAE5DC] dark:divide-[#24221F] text-xs">
              <div className="py-2 flex items-start justify-between gap-3">
                <dt className="text-[#78716C] dark:text-[#8E887E] shrink-0">文件名</dt>
                <dd className="font-mono text-[#292524] dark:text-[#E7E5E0] text-right break-all">
                  {detail.item.relativePath}
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-3">
                <dt className="text-[#78716C] dark:text-[#8E887E] shrink-0">日期来源</dt>
                <dd className="text-[#292524] dark:text-[#E7E5E0] text-right">{dateSourceLabel}</dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-3">
                <dt className="text-[#78716C] dark:text-[#8E887E] shrink-0">文件大小</dt>
                <dd className="font-mono text-[#292524] dark:text-[#E7E5E0] tabular-nums">
                  {formatFileSize(detail.item.sizeBytes)}
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-3">
                <dt className="text-[#78716C] dark:text-[#8E887E] shrink-0">章节数</dt>
                <dd className="font-mono text-[#292524] dark:text-[#E7E5E0] tabular-nums">
                  {detail.item.sectionCount}
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>

      <ConfirmModal
        open={deleteModalOpen}
        title="确认删除文档"
        description={`将从本地目录中永久移除文件「${detail.item.relativePath}」。此操作不可撤销，建议先下载备份。`}
        confirmLabel="确认删除"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteModalOpen(false)}
      />
    </div>
  );
}
