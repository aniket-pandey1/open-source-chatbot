import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  ExternalLink,
  FileText,
  Info,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatAnswerAsMarkdown,
  formatAnswerAsPlainText,
  renderSafeMarkdown,
} from '../engine/markdown';
import type { ChatMessage, IntentType } from '../types/knowledge';
import { SourceBadge, SourceStatusPill } from './SourceBadge';

const INTENT_LABELS: Readonly<Record<IntentType, string>> = {
  general: 'General Knowledge',
  entity: 'Entity Facts',
  travel: 'Travel Guide',
  primary_text: 'Primary Texts',
  academic: 'Academic Research',
  developer: 'Developer Q&A',
  definition: 'Dictionary',
  weather: 'Live Weather',
};

export function MessageItem({ message }: { readonly message: ChatMessage }) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [copiedType, setCopiedType] = useState<'md' | 'txt' | null>(null);

  const safeHtml = useMemo(() => {
    if (message.role === 'user') return '';
    return renderSafeMarkdown(message.content);
  }, [message.content, message.role]);

  const handleCopy = async (kind: 'md' | 'txt') => {
    const payload =
      kind === 'md'
        ? formatAnswerAsMarkdown(message)
        : formatAnswerAsPlainText(message);
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedType(kind);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Fallback ignored if clipboard permissions are restricted
    }
  };

  if (message.role === 'user') {
    return (
      <article
        aria-label="Your question"
        className="flex justify-end"
      >
        <div className="max-w-2xl rounded-2xl rounded-br-sm bg-sky-700 px-4 py-3 text-sm leading-relaxed text-white shadow-sm dark:bg-sky-600">
          <p className="whitespace-pre-wrap">{message.content}</p>
        </div>
      </article>
    );
  }

  const passages = message.passages ?? [];
  const citations = message.citations ?? [];
  const statuses = message.sourceStatuses ?? [];

  return (
    <article
      aria-label="Assistant response"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
            {message.modeUsed === 'ai' ? (
              <>
                <Cpu className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                In-Browser AI
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                Fast Extractive
              </>
            )}
          </span>
          {message.intent && (
            <span className="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              {INTENT_LABELS[message.intent]}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleCopy('md')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            aria-label="Copy answer as Markdown with citations"
          >
            {copiedType === 'md' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Copied MD
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy MD
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleCopy('txt')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            aria-label="Copy answer as plain text with citations"
          >
            {copiedType === 'txt' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Copied Text
              </>
            ) : (
              <>
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Copy Text
              </>
            )}
          </button>
        </div>
      </div>

      {message.fallbackNotice && (
        <div
          role="status"
          className="mb-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message.fallbackNotice}</span>
        </div>
      )}

      <div
        className="markdown-body text-slate-900 dark:text-slate-100"
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />

      {citations.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
          {citations.map((cite) => (
            <a
              key={cite.passageId}
              href={cite.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 transition hover:border-sky-400 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-sky-600 dark:hover:bg-slate-800"
            >
              <span className="font-semibold text-sky-700 dark:text-sky-400">
                [{cite.index}]
              </span>
              <span className="max-w-[200px] truncate">{cite.title}</span>
              <ExternalLink className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
            </a>
          ))}
        </div>
      )}

      {statuses.length > 0 && (
        <div
          aria-label="Knowledge source retrieval status"
          className="mt-3 flex flex-wrap items-center gap-1.5"
        >
          {statuses.map((st) => (
            <SourceStatusPill key={st.sourceId} status={st} />
          ))}
        </div>
      )}

      {passages.length > 0 && (
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <button
            type="button"
            aria-expanded={sourcesOpen}
            onClick={() => setSourcesOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-900 focus-visible:outline-2 focus-visible:outline-sky-600 dark:text-sky-400 dark:hover:text-sky-300"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            {sourcesOpen ? 'Hide' : 'Inspect'} retrieved source cards ({passages.length})
            {sourcesOpen ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {sourcesOpen && (
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {passages.map((passage, idx) => (
                <div
                  key={passage.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <SourceBadge sourceId={passage.sourceId} />
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        #{idx + 1}
                        {typeof passage.score === 'number' ? ` · BM25 ${passage.score.toFixed(2)}` : ''}
                      </span>
                    </div>
                    <a
                      href={passage.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900 hover:text-sky-700 hover:underline dark:text-slate-100 dark:hover:text-sky-400"
                    >
                      {passage.title}
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {passage.snippet}
                    </p>
                  </div>
                  <div className="mt-2 border-t border-slate-200/80 pt-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    License: {passage.license}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
