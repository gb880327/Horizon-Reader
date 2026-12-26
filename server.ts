import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  DirectoryConfig,
  HeadingItem,
  SummaryDetail,
  SummaryFrontmatter,
  SummaryItem,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_EXTENSIONS = new Set(['.md', '.markdown']);
const MAX_SCAN_DEPTH = 3;
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
const DEFAULT_SUMMARIES_DIR = path.resolve(__dirname, 'data', 'summaries');
const ENV_VAR_NAME = 'HORIZON_SUMMARIES_DIR';

function getConfiguredDir(): { dir: string; isEnvConfigured: boolean } {
  const rawEnv = process.env[ENV_VAR_NAME]?.trim();
  if (rawEnv) {
    return {
      dir: path.resolve(rawEnv),
      isEnvConfigured: true,
    };
  }
  return {
    dir: DEFAULT_SUMMARIES_DIR,
    isEnvConfigured: false,
  };
}

function isInsideBaseDir(baseReal: string, targetPath: string): boolean {
  const normalizedBase = baseReal.endsWith(path.sep) ? baseReal : baseReal + path.sep;
  return targetPath === baseReal || targetPath.startsWith(normalizedBase);
}

function hasAllowedExtension(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ALLOWED_EXTENSIONS.has(ext);
}

function sanitizeRelativeInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('\0') || trimmed.length > 512) return null;
  if (path.isAbsolute(trimmed)) return null;
  const normalized = path.posix.normalize(trimmed.replace(/\\/g, '/'));
  if (
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    normalized.includes('/../')
  ) {
    return null;
  }
  const segments = normalized.split('/');
  if (segments.some((seg) => !seg || seg.startsWith('.'))) {
    return null;
  }
  if (!hasAllowedExtension(normalized)) {
    return null;
  }
  return normalized;
}

function sanitizeFilename(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let name = raw.trim();
  if (!name || name.includes('\0')) return null;
  // Strip any directory portion
  name = path.basename(name.replace(/\\/g, '/'));
  if (!name || name.startsWith('.')) return null;
  // Replace disallowed characters with hyphen while preserving CJK, letters, digits, dot, underscore, hyphen
  name = name.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!name) return null;
  if (!hasAllowedExtension(name)) {
    name = `${name}.md`;
  }
  if (name.length > 160) return null;
  return name;
}

async function resolveSafeExistingFile(
  baseDir: string,
  relativeInput: unknown
): Promise<{ absPath: string; relativePath: string } | null> {
  const safeRel = sanitizeRelativeInput(relativeInput);
  if (!safeRel) return null;

  let baseReal: string;
  try {
    baseReal = await fs.realpath(baseDir);
  } catch {
    return null;
  }

  const candidate = path.resolve(baseReal, ...safeRel.split('/'));
  if (!isInsideBaseDir(baseReal, candidate) || candidate === baseReal) {
    return null;
  }

  try {
    const targetReal = await fs.realpath(candidate);
    if (!isInsideBaseDir(baseReal, targetReal) || targetReal === baseReal) {
      return null;
    }
    const stat = await fs.stat(targetReal);
    if (!stat.isFile()) return null;
    if (!hasAllowedExtension(targetReal)) return null;
    return {
      absPath: targetReal,
      relativePath: safeRel,
    };
  } catch {
    return null;
  }
}

function parseFrontmatter(raw: string): { frontmatter: SummaryFrontmatter; body: string } {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { frontmatter: {}, body: normalized };
  }
  const endIdx = normalized.indexOf('\n---\n', 4);
  const endIdxEOF = endIdx === -1 && normalized.endsWith('\n---') ? normalized.length - 4 : -1;
  const closePos = endIdx !== -1 ? endIdx : endIdxEOF;
  if (closePos === -1) {
    return { frontmatter: {}, body: normalized };
  }

  const block = normalized.slice(4, closePos);
  const body = endIdx !== -1 ? normalized.slice(closePos + 5).replace(/^\n+/, '') : '';
  const frontmatter: SummaryFrontmatter = {};
  const lines = block.split('\n');
  let activeListKey: 'tags' | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (activeListKey && trimmed.startsWith('- ')) {
      const val = trimmed.slice(2).trim().replace(/^['"]|['"]$/g, '');
      if (val) {
        frontmatter.tags = frontmatter.tags ?? [];
        frontmatter.tags.push(val);
      }
      continue;
    }
    activeListKey = null;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
    const rawVal = trimmed.slice(colonIdx + 1).trim();
    const unquoted = rawVal.replace(/^['"]|['"]$/g, '');

    if (key === 'title' && unquoted) frontmatter.title = unquoted;
    else if ((key === 'date' || key === 'published' || key === 'created') && unquoted) {
      frontmatter.date = unquoted;
    } else if ((key === 'summary' || key === 'description' || key === 'excerpt') && unquoted) {
      frontmatter.summary = unquoted;
    } else if (key === 'author' && unquoted) {
      frontmatter.author = unquoted;
    } else if (key === 'source' && unquoted) {
      frontmatter.source = unquoted;
    } else if (key === 'tags' || key === 'categories' || key === 'topics') {
      if (!rawVal) {
        activeListKey = 'tags';
      } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
        const items = rawVal
          .slice(1, -1)
          .split(',')
          .map((item) => item.trim().replace(/^['"]|['"]$/g, ''))
          .filter(Boolean);
        if (items.length) frontmatter.tags = items;
      } else if (unquoted) {
        frontmatter.tags = unquoted
          .split(/[,，]/)
          .map((item) => item.trim())
          .filter(Boolean);
      }
    }
  }

  return { frontmatter, body };
}

function slugifyHeading(text: string, seen: Map<string, number>): string {
  const base =
    text
      .toLowerCase()
      .replace(/[`*_~[\]()]/g, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
}

function extractHeadings(body: string): HeadingItem[] {
  const headings: HeadingItem[] = [];
  const seen = new Map<string, number>();
  let inCodeFence = false;

  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    const match = trimmed.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (match) {
      const level = match[1].length;
      const text = match[2]
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_`~]/g, '')
        .trim();
      if (text) {
        headings.push({
          id: slugifyHeading(text, seen),
          level,
          text,
        });
      }
    }
  }

  return headings;
}

function stripMarkdownForExcerpt(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+.*$/gm, ' ')
    .replace(/^>\s?/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/\|/g, ' ')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDateFromString(input: string): Date | null {
  // Match YYYY-MM-DD or YYYY_MM_DD or YYYY.MM.DD with optional time HH-mm or HH:mm
  const hyphenMatch = input.match(
    /(?:^|[^\d])(20\d{2})[-_./](0[1-9]|1[0-2])[-_./](0[1-9]|[12]\d|3[01])(?:[T _-]([01]\d|2[0-3])[:_-]?([0-5]\d))?(?:$|[^\d])/
  );
  if (hyphenMatch) {
    const [, y, m, d, hh, mm] = hyphenMatch;
    const date = new Date(
      Date.UTC(Number(y), Number(m) - 1, Number(d), hh ? Number(hh) : 12, mm ? Number(mm) : 0)
    );
    if (!Number.isNaN(date.getTime())) return date;
  }

  // Match compact YYYYMMDD
  const compactMatch = input.match(
    /(?:^|[^\d])(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:$|[^\d])/
  );
  if (compactMatch) {
    const [, y, m, d] = compactMatch;
    const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 12, 0));
    if (!Number.isNaN(date.getTime())) return date;
  }

  const parsed = Date.parse(input);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed);
  }
  return null;
}

function formatDateLabels(date: Date): { dateISO: string; dateDisplay: string; yearMonth: string } {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return {
    dateISO: date.toISOString(),
    dateDisplay: `${y}-${m}-${d}`,
    yearMonth: `${y} 年 ${Number(m)} 月`,
  };
}

function computeReadingStats(body: string): {
  charCount: number;
  wordCount: number;
  readingMinutes: number;
} {
  const plain = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_`~|-]+/g, ' ')
    .trim();

  const cjkMatches = plain.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) ?? [];
  const latinWords = plain
    .replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ')
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w));

  const cjkCount = cjkMatches.length;
  const wordCount = cjkCount + latinWords.length;
  const minutesRaw = cjkCount / 380 + latinWords.length / 220;
  return {
    charCount: plain.replace(/\s+/g, '').length,
    wordCount,
    readingMinutes: Math.max(1, Math.round(minutesRaw)),
  };
}

function deriveTitle(
  filename: string,
  frontmatter: SummaryFrontmatter,
  headings: HeadingItem[]
): string {
  if (frontmatter.title) return frontmatter.title;
  const h1 = headings.find((h) => h.level === 1);
  if (h1) return h1.text;
  return path.basename(filename, path.extname(filename)).replace(/[-_]+/g, ' ');
}

function buildMatchSnippet(rawText: string, queryLower: string): string | undefined {
  const plain = stripMarkdownForExcerpt(rawText);
  const idx = plain.toLowerCase().indexOf(queryLower);
  if (idx === -1) return undefined;
  const start = Math.max(0, idx - 36);
  const end = Math.min(plain.length, idx + queryLower.length + 74);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < plain.length ? '…' : '';
  return `${prefix}${plain.slice(start, end).trim()}${suffix}`;
}

async function inspectDirectory(dir: string, isEnvConfigured: boolean): Promise<DirectoryConfig> {
  const nowISO = new Date().toISOString();
  try {
    const stat = await fs.stat(dir);
    if (!stat.isDirectory()) {
      return {
        envVarName: ENV_VAR_NAME,
        activeDir: dir,
        isEnvConfigured,
        exists: true,
        isReadable: false,
        isWritable: false,
        fileCount: 0,
        totalBytes: 0,
        lastScannedAt: nowISO,
        errorMessage: '配置的环境变量路径不是一个文件夹。',
      };
    }
    await fs.access(dir, fs.constants.R_OK);
    let isWritable = false;
    try {
      await fs.access(dir, fs.constants.W_OK);
      isWritable = true;
    } catch {
      isWritable = false;
    }
    return {
      envVarName: ENV_VAR_NAME,
      activeDir: dir,
      isEnvConfigured,
      exists: true,
      isReadable: true,
      isWritable,
      fileCount: 0,
      totalBytes: 0,
      lastScannedAt: nowISO,
      errorMessage: null,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    return {
      envVarName: ENV_VAR_NAME,
      activeDir: dir,
      isEnvConfigured,
      exists: code !== 'ENOENT',
      isReadable: false,
      isWritable: false,
      fileCount: 0,
      totalBytes: 0,
      lastScannedAt: nowISO,
      errorMessage:
        code === 'ENOENT'
          ? `未找到目录：${dir}。请确认目录存在或调整 ${ENV_VAR_NAME} 环境变量。`
          : `无法读取目录：${dir}（${code ?? '未知错误'}）。`,
    };
  }
}

async function collectMarkdownFiles(
  baseReal: string,
  currentDir: string,
  depth: number
): Promise<{ absPath: string; relativePath: string }[]> {
  if (depth > MAX_SCAN_DEPTH) return [];
  const results: { absPath: string; relativePath: string }[] = [];
  let entries;
  try {
    entries = await fs.readdir(currentDir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const entryPath = path.join(currentDir, entry.name);
    let realPath: string;
    try {
      realPath = await fs.realpath(entryPath);
    } catch {
      continue;
    }
    if (!isInsideBaseDir(baseReal, realPath)) continue;

    let stat;
    try {
      stat = await fs.stat(realPath);
    } catch {
      continue;
    }

    if (stat.isDirectory()) {
      const nested = await collectMarkdownFiles(baseReal, realPath, depth + 1);
      results.push(...nested);
    } else if (stat.isFile() && hasAllowedExtension(entry.name)) {
      const rel = path.relative(baseReal, realPath).split(path.sep).join('/');
      results.push({ absPath: realPath, relativePath: rel });
    }
  }
  return results;
}

async function buildSummaryItem(
  absPath: string,
  relativePath: string
): Promise<{ item: SummaryItem; raw: string; body: string; frontmatter: SummaryFrontmatter; headings: HeadingItem[] } | null> {
  let stat;
  try {
    stat = await fs.stat(absPath);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size > MAX_FILE_SIZE_BYTES) return null;

  let raw: string;
  try {
    raw = await fs.readFile(absPath, 'utf-8');
  } catch {
    return null;
  }

  const filename = path.basename(relativePath);
  const { frontmatter, body } = parseFrontmatter(raw);
  const headings = extractHeadings(body);
  const title = deriveTitle(filename, frontmatter, headings);

  const fromFilename = parseDateFromString(relativePath);
  const fromFrontmatter = frontmatter.date ? parseDateFromString(frontmatter.date) : null;
  const resolvedDate = fromFilename ?? fromFrontmatter ?? stat.mtime;
  const dateSource: SummaryItem['dateSource'] = fromFilename
    ? 'filename'
    : fromFrontmatter
      ? 'frontmatter'
      : 'mtime';

  const { dateISO, dateDisplay, yearMonth } = formatDateLabels(resolvedDate);
  const plainExcerpt = frontmatter.summary || stripMarkdownForExcerpt(body);
  const excerpt = plainExcerpt.length > 165 ? `${plainExcerpt.slice(0, 165).trim()}…` : plainExcerpt;
  const { charCount, wordCount, readingMinutes } = computeReadingStats(body);
  const sectionCount = headings.filter((h) => h.level === 2 || h.level === 3).length;

  return {
    item: {
      id: relativePath,
      relativePath,
      filename,
      title,
      dateISO,
      dateDisplay,
      yearMonth,
      dateSource,
      excerpt: excerpt || '无预览摘要，点击查看完整文档内容。',
      tags: frontmatter.tags?.slice(0, 6) ?? [],
      sizeBytes: stat.size,
      mtimeISO: stat.mtime.toISOString(),
      readingMinutes,
      charCount,
      wordCount,
      sectionCount,
    },
    raw,
    body,
    frontmatter,
    headings,
  };
}

const app = express();
app.use(express.json({ limit: '2.5mb' }));

app.get('/api/config', async (_req: Request, res: Response) => {
  const { dir, isEnvConfigured } = getConfiguredDir();
  const config = await inspectDirectory(dir, isEnvConfigured);
  if (config.isReadable) {
    try {
      const baseReal = await fs.realpath(dir);
      const files = await collectMarkdownFiles(baseReal, baseReal, 0);
      let totalBytes = 0;
      for (const f of files) {
        try {
          const st = await fs.stat(f.absPath);
          totalBytes += st.size;
        } catch {
          // skip vanished file
        }
      }
      config.fileCount = files.length;
      config.totalBytes = totalBytes;
    } catch {
      // keep zero counts
    }
  }
  res.json(config);
});

app.get('/api/summaries', async (req: Request, res: Response) => {
  const { dir, isEnvConfigured } = getConfiguredDir();
  const config = await inspectDirectory(dir, isEnvConfigured);
  const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const queryLower = query.toLowerCase();
  const sort = req.query.sort === 'asc' ? 'asc' : 'desc';

  if (!config.isReadable) {
    res.json({ config, items: [] });
    return;
  }

  let baseReal: string;
  try {
    baseReal = await fs.realpath(dir);
  } catch {
    res.json({ config, items: [] });
    return;
  }

  const files = await collectMarkdownFiles(baseReal, baseReal, 0);
  const items: SummaryItem[] = [];
  let totalBytes = 0;

  for (const f of files) {
    const parsed = await buildSummaryItem(f.absPath, f.relativePath);
    if (!parsed) continue;
    totalBytes += parsed.item.sizeBytes;

    if (queryLower) {
      const inTitle = parsed.item.title.toLowerCase().includes(queryLower);
      const inFile = parsed.item.relativePath.toLowerCase().includes(queryLower);
      const inTags = parsed.item.tags.some((t) => t.toLowerCase().includes(queryLower));
      const inBody = parsed.body.toLowerCase().includes(queryLower);
      if (!inTitle && !inFile && !inTags && !inBody) continue;
      if (inBody) {
        parsed.item.matchSnippet = buildMatchSnippet(parsed.body, queryLower);
      }
    }

    items.push(parsed.item);
  }

  items.sort((a, b) => {
    const diff = new Date(a.dateISO).getTime() - new Date(b.dateISO).getTime();
    if (diff !== 0) return sort === 'desc' ? -diff : diff;
    return sort === 'desc'
      ? b.filename.localeCompare(a.filename)
      : a.filename.localeCompare(b.filename);
  });

  config.fileCount = files.length;
  config.totalBytes = totalBytes;

  res.json({ config, items });
});

app.get('/api/summaries/doc', async (req: Request, res: Response) => {
  const { dir } = getConfiguredDir();
  const resolved = await resolveSafeExistingFile(dir, req.query.path);
  if (!resolved) {
    res.status(404).json({ error: '未找到指定文档或文件路径无效。' });
    return;
  }

  const parsed = await buildSummaryItem(resolved.absPath, resolved.relativePath);
  if (!parsed) {
    res.status(500).json({ error: '无法读取或解析该文档。' });
    return;
  }

  const detail: SummaryDetail = {
    item: parsed.item,
    raw: parsed.raw,
    body: parsed.body,
    frontmatter: parsed.frontmatter,
    headings: parsed.headings,
  };

  res.json(detail);
});

app.get('/api/summaries/download', async (req: Request, res: Response) => {
  const { dir } = getConfiguredDir();
  const resolved = await resolveSafeExistingFile(dir, req.query.path);
  if (!resolved) {
    res.status(404).json({ error: '未找到指定文档。' });
    return;
  }

  const downloadName = path.basename(resolved.relativePath);
  const encoded = encodeURIComponent(downloadName);
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="summary.md"; filename*=UTF-8''${encoded}`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');

  try {
    const content = await fs.readFile(resolved.absPath, 'utf-8');
    res.send(content);
  } catch {
    res.status(500).json({ error: '读取文件失败。' });
  }
});

app.post('/api/summaries', async (req: Request, res: Response) => {
  const { dir } = getConfiguredDir();
  const safeName = sanitizeFilename(req.body?.filename);
  const content = typeof req.body?.content === 'string' ? req.body.content : null;
  const overwrite = req.body?.overwrite === true;

  if (!safeName) {
    res.status(400).json({ error: '请输入合法的 Markdown 文件名（例如 horizon-2026-12-26.md）。' });
    return;
  }
  if (content === null) {
    res.status(400).json({ error: '文件内容不能为空。' });
    return;
  }
  if (Buffer.byteLength(content, 'utf-8') > MAX_FILE_SIZE_BYTES) {
    res.status(413).json({ error: '文件大小超过 2 MB 上限。' });
    return;
  }

  let baseReal: string;
  try {
    await fs.mkdir(dir, { recursive: true });
    baseReal = await fs.realpath(dir);
  } catch {
    res.status(500).json({ error: '无法访问或创建目标目录，请检查目录权限。' });
    return;
  }

  const targetPath = path.resolve(baseReal, safeName);
  if (!isInsideBaseDir(baseReal, targetPath) || targetPath === baseReal) {
    res.status(400).json({ error: '无效的文件路径。' });
    return;
  }

  try {
    if (!overwrite) {
      const exists = await fs
        .access(targetPath)
        .then(() => true)
        .catch(() => false);
      if (exists) {
        res.status(409).json({ error: `文件 ${safeName} 已存在，如需替换请勾选覆盖选项。` });
        return;
      }
    }
    await fs.writeFile(targetPath, content, 'utf-8');
    const parsed = await buildSummaryItem(targetPath, safeName);
    res.status(201).json({ item: parsed?.item ?? null });
  } catch {
    res.status(500).json({ error: '写入文件失败，请检查目录写入权限。' });
  }
});

app.put('/api/summaries/doc', async (req: Request, res: Response) => {
  const { dir } = getConfiguredDir();
  const resolved = await resolveSafeExistingFile(dir, req.body?.path);
  const content = typeof req.body?.content === 'string' ? req.body.content : null;

  if (!resolved) {
    res.status(404).json({ error: '未找到指定文档。' });
    return;
  }
  if (content === null) {
    res.status(400).json({ error: '文档内容无效。' });
    return;
  }
  if (Buffer.byteLength(content, 'utf-8') > MAX_FILE_SIZE_BYTES) {
    res.status(413).json({ error: '文件大小超过 2 MB 上限。' });
    return;
  }

  try {
    await fs.writeFile(resolved.absPath, content, 'utf-8');
    const parsed = await buildSummaryItem(resolved.absPath, resolved.relativePath);
    if (!parsed) {
      res.status(500).json({ error: '保存后重新解析失败。' });
      return;
    }
    res.json({
      item: parsed.item,
      raw: parsed.raw,
      body: parsed.body,
      frontmatter: parsed.frontmatter,
      headings: parsed.headings,
    });
  } catch {
    res.status(500).json({ error: '保存文档失败，请检查目录写入权限。' });
  }
});

app.delete('/api/summaries/doc', async (req: Request, res: Response) => {
  const { dir } = getConfiguredDir();
  const resolved = await resolveSafeExistingFile(dir, req.query.path);
  if (!resolved) {
    res.status(404).json({ error: '未找到指定文档。' });
    return;
  }

  try {
    await fs.unlink(resolved.absPath);
    res.json({ deleted: true, path: resolved.relativePath });
  } catch {
    res.status(500).json({ error: '删除文件失败，请检查目录写入权限。' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const { dir, isEnvConfigured } = getConfiguredDir();
    console.log(
      `Horizon Reader server listening on http://localhost:${PORT} (summaries dir: ${dir}${isEnvConfigured ? ', from env' : ', default fallback'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
