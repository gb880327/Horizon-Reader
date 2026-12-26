export interface SummaryFrontmatter {
  title?: string;
  date?: string;
  tags?: string[];
  summary?: string;
  author?: string;
  source?: string;
}

export interface HeadingItem {
  id: string;
  level: number;
  text: string;
}

export interface SummaryItem {
  id: string;
  relativePath: string;
  filename: string;
  title: string;
  dateISO: string;
  dateDisplay: string;
  yearMonth: string;
  dateSource: 'filename' | 'frontmatter' | 'mtime';
  excerpt: string;
  tags: string[];
  sizeBytes: number;
  mtimeISO: string;
  readingMinutes: number;
  charCount: number;
  wordCount: number;
  sectionCount: number;
  matchSnippet?: string;
}

export interface SummaryDetail {
  item: SummaryItem;
  raw: string;
  body: string;
  frontmatter: SummaryFrontmatter;
  headings: HeadingItem[];
}

export interface DirectoryConfig {
  envVarName: string;
  activeDir: string;
  isEnvConfigured: boolean;
  exists: boolean;
  isReadable: boolean;
  isWritable: boolean;
  fileCount: number;
  totalBytes: number;
  lastScannedAt: string;
  errorMessage: string | null;
}

export interface ListSummariesResponse {
  config: DirectoryConfig;
  items: SummaryItem[];
}
