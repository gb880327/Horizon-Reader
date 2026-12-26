import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DirectoryConfig, SummaryItem } from '../types';
import { formatFileSize, formatScanTime } from '../lib/format';
import { ConfirmModal } from './ConfirmModal';

interface DirectoryManagerProps {
  config: DirectoryConfig;
  items: SummaryItem[];
  onOpenDoc: (relativePath: string) => void;
  onCreateFile: (filename: string, content: string, overwrite: boolean) => Promise<boolean>;
  onDeleteFile: (relativePath: string) => Promise<boolean>;
  onNotify: (message: string) => void;
}

export function DirectoryManager({
  config,
  items,
  onOpenDoc,
  onCreateFile,
  onDeleteFile,
  onNotify,
}: DirectoryManagerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newFilename, setNewFilename] = useState(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `horizon-${y}-${m}-${d}.md`;
  });
  const [newContent, setNewContent] = useState(
    '# Horizon 每日简报\n\n## 重点摘要\n\n- 在此录入或粘贴你的新闻摘要内容。\n'
  );
  const [overwrite, setOverwrite] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [targetDelete, setTargetDelete] = useState<SummaryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const envCommand = `HORIZON_SUMMARIES_DIR=/root/Horizon/data/summaries/ npm start`;

  const handleCopyEnvCmd = async () => {
    try {
      await navigator.clipboard.writeText(envCommand);
      setCopiedCmd(true);
      onNotify('已复制环境变量启动命令');
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      onNotify('复制失败');
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    let uploaded = 0;
    for (const file of Array.from(fileList)) {
      const text = await file.text();
      const ok = await onCreateFile(file.name, text, false);
      if (ok) uploaded += 1;
    }

    if (uploaded > 0) {
      onNotify(`成功导入 ${uploaded} 个 Markdown 文档`);
    }
    e.target.value = '';
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFilename.trim()) return;
    setSubmitting(true);
    const ok = await onCreateFile(newFilename.trim(), newContent, overwrite);
    setSubmitting(false);
    if (ok) {
      setShowCreateForm(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!targetDelete) return;
    setDeleting(true);
    const ok = await onDeleteFile(targetDelete.relativePath);
    setDeleting(false);
    if (ok) {
      setTargetDelete(null);
    }
  };

  return (
    <div className="space-y-12">
      {/* Header */}
      <section className="p-6 sm:p-8 rounded-xl border border-[#E2DDD4] dark:border-[#232934] bg-gradient-to-br from-[#F0F5FC] via-[#FAF8F4] to-[#EDF7F5] dark:from-[#141B29] dark:via-[#12151C] dark:to-[#111D1B]">
        <h1 className="font-serif text-[clamp(1.75rem,3vw,2.35rem)] font-medium tracking-[-0.02em] text-[#172554] dark:text-[#F0F6FF]">
          目录与文件管理
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#475569] dark:text-[#B0B8C5] max-w-2xl">
          服务通过环境变量{' '}
          <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-[#E0E7FF] dark:bg-[#1E3A8A]/40 text-[#1E3A8A] dark:text-[#BFDBFE]">
            {config.envVarName}
          </code>{' '}
          动态读取 Horizon 生成的 Markdown 摘要文件。每次访问或点击右上角「刷新目录」都会实时重新扫描磁盘。
        </p>
      </section>

      {/* Directory Status Specification Cards (top hairline color accents) */}
      <dl className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="p-5 rounded-lg bg-[#FFFFFF] dark:bg-[#141820] border border-[#E2DDD4] dark:border-[#232934] border-t-2 border-t-[#1D4ED8] dark:border-t-[#60A5FA]">
          <dt className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">当前读取路径</dt>
          <dd className="mt-2 font-mono text-[13px] leading-snug text-[#172554] dark:text-[#E2E8F0] break-all">
            {config.activeDir}
          </dd>
          <p className="mt-2 text-xs text-[#64748B] dark:text-[#8E96A4]">
            {config.isEnvConfigured
              ? '来源：环境变量 HORIZON_SUMMARIES_DIR'
              : '来源：未设置环境变量，使用默认示例目录'}
          </p>
        </div>

        <div className="p-5 rounded-lg bg-[#FFFFFF] dark:bg-[#141820] border border-[#E2DDD4] dark:border-[#232934] border-t-2 border-t-[#0F766E] dark:border-t-[#5EEAD4]">
          <dt className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">访问权限</dt>
          <dd className="mt-2 text-base font-medium text-[#0F766E] dark:text-[#5EEAD4]">
            {!config.exists
              ? '目录不存在'
              : !config.isReadable
                ? '无法读取'
                : config.isWritable
                  ? '可读可写'
                  : '仅只读'}
          </dd>
          <p className="mt-2 text-xs text-[#64748B] dark:text-[#8E96A4]">
            {config.errorMessage ?? '支持自动扫描 3 层以内的子目录'}
          </p>
        </div>

        <div className="p-5 rounded-lg bg-[#FFFFFF] dark:bg-[#141820] border border-[#E2DDD4] dark:border-[#232934] border-t-2 border-t-[#D97706] dark:border-t-[#FBBF24]">
          <dt className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">文档总量</dt>
          <dd className="mt-1.5 font-mono text-2xl font-medium text-[#B45309] dark:text-[#FCD34D] tabular-nums">
            {config.fileCount}
          </dd>
          <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#8E96A4] tabular-nums">
            合计占用 {formatFileSize(config.totalBytes)}
          </p>
        </div>

        <div className="p-5 rounded-lg bg-[#FFFFFF] dark:bg-[#141820] border border-[#E2DDD4] dark:border-[#232934] border-t-2 border-t-[#4338CA] dark:border-t-[#A5B4FC]">
          <dt className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">最近扫描</dt>
          <dd className="mt-1.5 font-mono text-2xl font-medium text-[#4338CA] dark:text-[#A5B4FC] tabular-nums">
            {formatScanTime(config.lastScannedAt)}
          </dd>
          <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#8E96A4]">
            仅索引 .md 与 .markdown 文档
          </p>
        </div>
      </dl>

      {/* Env Variable Deployment Instructions */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium text-[#1E3A8A] dark:text-[#93C5FD]">
          <FolderOpen className="w-4 h-4" />
          <span>指向你的 Horizon 摘要目录</span>
        </div>
        <p className="text-sm text-[#475569] dark:text-[#B0B8C5] leading-relaxed max-w-2xl">
          在服务器上启动站点前设置环境变量，或在项目根目录的{' '}
          <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#EEF2FF] text-[#1E3A8A] dark:bg-[#1E3A8A]/30 dark:text-[#BFDBFE]">
            .env
          </code>{' '}
          文件中写入目录路径即可直接读取。
        </p>
        <div className="flex items-center justify-between gap-4 px-4 py-3.5 bg-[#F2F5FA] dark:bg-[#151A24] border border-[#D4DCE8] dark:border-[#263042] rounded-lg">
          <code className="font-mono text-xs sm:text-[13px] text-[#172554] dark:text-[#E2E8F0] overflow-x-auto whitespace-nowrap">
            {envCommand}
          </code>
          <button
            type="button"
            onClick={handleCopyEnvCmd}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] border border-[#C7D2E5] dark:border-[#32405A] bg-[#FFFFFF] dark:bg-[#1C2331] rounded-md hover:bg-[#EFF6FF] dark:hover:bg-[#232D40] transition-colors whitespace-nowrap shrink-0"
          >
            {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedCmd ? '已复制' : '复制命令'}
          </button>
        </div>
      </section>

      {/* File Management Table & Actions */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-serif text-xl font-medium text-[#1C1917] dark:text-[#F5F2EC]">
            目录文件清单
          </h2>
          {config.isWritable ? (
            <div className="flex items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".md,.markdown,text/markdown"
                multiple
                className="hidden"
                onChange={handleFileUpload}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1C1917] dark:text-[#F2EFE9] border border-[#D6CFC2] dark:border-[#34312C] rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1D1A] transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                导入 .md 文件
              </button>
              <button
                type="button"
                onClick={() => setShowCreateForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                新建文档
              </button>
            </div>
          ) : null}
        </div>

        {/* Inline Create Document Form */}
        {showCreateForm ? (
          <form
            onSubmit={handleCreateSubmit}
            className="p-5 bg-[#FFFFFF] dark:bg-[#181715] border border-[#E5E0D8] dark:border-[#2B2925] rounded-lg space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-4 items-end">
              <div>
                <label
                  htmlFor="new-md-filename"
                  className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E] mb-1.5"
                >
                  文件名（自动补全 .md 后缀）
                </label>
                <input
                  id="new-md-filename"
                  type="text"
                  value={newFilename}
                  onChange={(e) => setNewFilename(e.target.value)}
                  required
                  placeholder="horizon-2026-12-26.md"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-[#F9F7F3] dark:bg-[#121110] border border-[#D6CFC2] dark:border-[#34312C] rounded-md text-[#1C1917] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] dark:focus:ring-[#93C5FD]"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#57534E] dark:text-[#A8A29E] pb-2.5 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={overwrite}
                  onChange={(e) => setOverwrite(e.target.checked)}
                  className="accent-[#1E3A8A] dark:accent-[#93C5FD]"
                />
                若同名则覆盖
              </label>
            </div>

            <div>
              <label
                htmlFor="new-md-content"
                className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E] mb-1.5"
              >
                Markdown 内容
              </label>
              <textarea
                id="new-md-content"
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                rows={8}
                required
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#F9F7F3] dark:bg-[#121110] border border-[#D6CFC2] dark:border-[#34312C] rounded-md text-[#1C1917] dark:text-[#F2EFE9] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] dark:focus:ring-[#93C5FD]"
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-4 py-2 text-xs font-medium text-[#57534E] dark:text-[#A8A29E] border border-[#D6CFC2] dark:border-[#34312C] rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#23221F] transition-colors whitespace-nowrap"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] rounded-md transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {submitting ? '写入中…' : '保存至目录'}
              </button>
            </div>
          </form>
        ) : null}

        {/* Minimal hairline table */}
        {items.length === 0 ? (
          <div className="py-14 text-center border-t border-b border-[#E5E0D8] dark:border-[#292825] text-sm text-[#78716C] dark:text-[#A8A29E]">
            当前目录下暂无可显示的 Markdown 文件。
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-[#E5E0D8] dark:border-[#292825]">
            <table className="w-full text-sm border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-[#D6CFC2] dark:border-[#34312C] text-left text-xs font-medium text-[#78716C] dark:text-[#A8A29E]">
                  <th className="py-3 pr-4">文档标题与路径</th>
                  <th className="py-3 px-4 whitespace-nowrap">日期</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">字数</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">大小</th>
                  <th className="py-3 pl-4 whitespace-nowrap text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE5DC] dark:divide-[#24221F]">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-[#F2EFE9]/60 dark:hover:bg-[#191816] transition-colors"
                  >
                    <td className="py-3.5 pr-4 min-w-[240px]">
                      <button
                        type="button"
                        onClick={() => onOpenDoc(item.relativePath)}
                        className="text-left font-medium text-[#1C1917] dark:text-[#F2EFE9] hover:text-[#1E3A8A] dark:hover:text-[#93C5FD] transition-colors line-clamp-1"
                      >
                        {item.title}
                      </button>
                      <div className="mt-0.5 font-mono text-xs text-[#78716C] dark:text-[#8E887E] truncate max-w-md">
                        {item.relativePath}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#57534E] dark:text-[#A8A29E] whitespace-nowrap">
                      {item.dateDisplay}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#57534E] dark:text-[#A8A29E] text-right whitespace-nowrap">
                      {item.wordCount.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#57534E] dark:text-[#A8A29E] text-right whitespace-nowrap">
                      {formatFileSize(item.sizeBytes)}
                    </td>
                    <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <a
                          href={`/api/summaries/download?path=${encodeURIComponent(item.relativePath)}`}
                          download={item.filename}
                          className="text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#F5F2EC] transition-colors"
                          aria-label={`下载 ${item.filename}`}
                          title="下载"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                        {config.isWritable ? (
                          <button
                            type="button"
                            onClick={() => setTargetDelete(item)}
                            className="text-[#78716C] hover:text-[#991B1B] dark:text-[#8E887E] dark:hover:text-[#FCA5A5] transition-colors"
                            aria-label={`删除 ${item.filename}`}
                            title="删除"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        open={targetDelete !== null}
        title="确认删除文档"
        description={
          targetDelete
            ? `将从目录中永久移除文件「${targetDelete.relativePath}」。此操作不可撤销。`
            : ''
        }
        confirmLabel="确认删除"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setTargetDelete(null)}
      />
    </div>
  );
}
