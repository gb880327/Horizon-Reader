import { Children, isValidElement, useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { sanitizeHref, sanitizeImageSrc, slugifyText } from '../lib/format';

interface MarkdownRendererProps {
  content: string;
}

function extractNodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return '';
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const codeText = extractNodeText(children).replace(/\n$/, '');
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="relative group my-6">
      <button
        type="button"
        onClick={handleCopy}
        className="no-print absolute right-3 top-3 flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#57534E] dark:text-[#A8A29E] bg-[#F9F7F3] dark:bg-[#22201D] border border-[#DDD6C9] dark:border-[#34312C] rounded hover:text-[#1C1917] dark:hover:text-[#F5F2EC] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity whitespace-nowrap"
        aria-label="复制代码"
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5" />
            已复制
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5" />
            复制
          </>
        )}
      </button>
      <pre className="!my-0">{children}</pre>
    </div>
  );
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  const components = useMemo(() => {
    const seenSlugs = new Map<string, number>();

    const makeHeading = (Tag: 'h1' | 'h2' | 'h3' | 'h4') => {
      return ({ children }: { children?: ReactNode }) => {
        const text = Children.toArray(children).map(extractNodeText).join('');
        const id = slugifyText(text, seenSlugs);
        return <Tag id={id}>{children}</Tag>;
      };
    };

    return {
      h1: makeHeading('h1'),
      h2: makeHeading('h2'),
      h3: makeHeading('h3'),
      h4: makeHeading('h4'),
      a: ({ href, children }: { href?: string; children?: ReactNode }) => {
        const safe = sanitizeHref(href);
        const isExternal = safe.startsWith('http://') || safe.startsWith('https://');
        return (
          <a
            href={safe}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
          >
            {children}
            {isExternal ? (
              <ExternalLink
                className="inline-block w-3 h-3 ml-1 -mt-0.5 opacity-60 shrink-0"
                aria-hidden="true"
              />
            ) : null}
          </a>
        );
      },
      img: ({ src, alt }: { src?: string; alt?: string }) => {
        const safe = sanitizeImageSrc(src);
        if (!safe) return null;
        return (
          <img
            src={safe}
            alt={alt ?? ''}
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        );
      },
      pre: ({ children }: { children?: ReactNode }) => <CodeBlock>{children}</CodeBlock>,
      input: ({ type, checked }: { type?: string; checked?: boolean }) => {
        if (type === 'checkbox') {
          return (
            <input
              type="checkbox"
              checked={Boolean(checked)}
              readOnly
              className="mr-2 align-middle accent-[#1E3A8A] dark:accent-[#93C5FD]"
            />
          );
        }
        return null;
      },
    };
  }, [content]);

  return (
    <div className="editorial-prose">
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
