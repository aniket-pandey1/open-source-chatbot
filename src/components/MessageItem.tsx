import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CornerDownRight,
  Cpu,
  ExternalLink,
  FileText,
  Info,
  Pencil,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { buildFollowUpSuggestions } from '../engine/followups';
import {
  formatAnswerAsMarkdown,
  formatAnswerAsPlainText,
  renderSafeMarkdown,
} from '../engine/markdown';
import type { ChatMessage, IntentType, SourceId } from '../types/knowledge';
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
  books: 'Books & Textbooks',
  news: 'News & Space',
  economics: 'World Data & Economics',
  quotes: 'Quotes & Attribution',
};

const SOURCE_DOT_COLORS: Readonly<Record<SourceId, string>> = {
  wikipedia: 'bg-sky-500',
  wikidata: 'bg-emerald-500',
  wikivoyage: 'bg-teal-500',
  wikisource: 'bg-amber-500',
  wiktionary: 'bg-violet-500',
  wikiquote: 'bg-yellow-500',
  wikibooks: 'bg-lime-500',
  wikinews: 'bg-blue-500',
  openalex: 'bg-indigo-500',
  crossref: 'bg-fuchsia-500',
  arxiv: 'bg-rose-500',
  openlibrary: 'bg-amber-600',
  gutendex: 'bg-stone-500',
  stackexchange: 'bg-orange-500',
  hackernews: 'bg-orange-600',
  dictionary: 'bg-purple-500',
  openmeteo: 'bg-cyan-500',
  worldbank: 'bg-emerald-600',
  spaceflight: 'bg-slate-500',
};

interface MessageItemProps {
  readonly message: ChatMessage;
  readonly previousUserQuery?: string;
  readonly isLatestAssistant?: boolean;
  readonly isStreamingNew?: boolean;
  readonly isBusy?: boolean;
  readonly onEditPrompt?: (messageId: string, updatedContent: string) => void;
  readonly onRegenerate?: (assistantMessageId: string) => void;
  readonly onFollowUp?: (prompt: string) => void;
}

export function MessageItem({
  message,
  previousUserQuery,
  isLatestAssistant = false,
  isStreamingNew = false,
  isBusy = false,
  onEditPrompt,
  onRegenerate,
  onFollowUp,
}: MessageItemProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [copiedType, setCopiedType] = useState<'md' | 'txt' | null>(null);
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content);
  const [revealedChars, setRevealedChars] = useState<number>(
    isStreamingNew ? 0 : message.content.length,
  );

  // Smooth progressive text reveal for newly generated replies
  useEffect(() => {
    if (!isStreamingNew) {
      setRevealedChars(message.content.length);
      return;
    }
    setRevealedChars(0);
    const total = message.content.length;
    const step = Math.max(12, Math.ceil(total / 26));
    const timer = window.setInterval(() => {
      setRevealedChars((prev) => {
        if (prev + step >= total) {
          window.clearInterval(timer);
          return total;
        }
        return prev + step;
      });
    }, 18);
    return () => window.clearInterval(timer);
  }, [isStreamingNew, message.content]);

  const isRevealing = revealedChars < message.content.length;
  const visibleContent = isRevealing
    ? message.content.slice(0, revealedChars)
    : message.content;

  const safeHtml = useMemo(() => {
    if (message.role === 'user') return '';
    return renderSafeMarkdown(visibleContent);
  }, [visibleContent, message.role]);

  const followUps = useMemo(() => {
    if (!isLatestAssistant || message.role !== 'assistant' || !previousUserQuery) {
      return [];
    }
    return buildFollowUpSuggestions(
      previousUserQuery,
      message.intent,
      message.passages ?? [],
    );
  }, [isLatestAssistant, message.role, message.intent, message.passages, previousUserQuery]);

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
    if (isEditing) {
      return (
        <article
          aria-label="Edit your question"
          className="animate-fade-in-up ml-auto w-full max-w-2xl rounded-3xl border border-slate-300 bg-white p-3.5 shadow-sm dark:border-[#444] dark:bg-[#2f2f2f]"
        >
          <textarea
            rows={3}
            autoFocus
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (editDraft.trim()) {
                  setIsEditing(false);
                  onEditPrompt?.(message.id, editDraft.trim());
                }
              }
              if (e.key === 'Escape') {
                setIsEditing(false);
                setEditDraft(message.content);
              }
            }}
            aria-label="Edited question"
            className="w-full resize-none bg-transparent text-sm leading-relaxed text-slate-900 focus:outline-none dark:text-[#ececec]"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setIsEditing(false);
                setEditDraft(message.content);
              }}
              className="rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#484848] dark:text-[#d4d4d4] dark:hover:bg-[#3a3a3a]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!editDraft.trim() || isBusy}
              onClick={() => {
                setIsEditing(false);
                onEditPrompt?.(message.id, editDraft.trim());
              }}
              className="rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-40 dark:bg-[#ececec] dark:text-[#171717] dark:hover:bg-white"
            >
              Send
            </button>
          </div>
        </article>
      );
    }

    return (
      <article
        aria-label="Your question"
        className="group animate-fade-in-up flex items-center justify-end gap-2"
      >
        {onEditPrompt && !isBusy && (
          <button
            type="button"
            onClick={() => {
              setEditDraft(message.content);
              setIsEditing(true);
            }}
            title="Edit and resend prompt"
            aria-label="Edit prompt"
            className="rounded-full p-1.5 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-slate-700 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:hover:bg-[#2f2f2f] dark:hover:text-white"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <div className="max-w-2xl rounded-3xl bg-[#f4f4f4] px-4 py-2.5 text-[15px] leading-relaxed text-slate-900 dark:bg-[#2f2f2f] dark:text-[#ececec]">
          <p className="whitespace-pre-wrap">{message.content}</p>
        </div>
      </article>
    );
  }

  const passages = message.passages ?? [];
  const citations = message.citations ?? [];
  const statuses = message.sourceStatuses ?? [];
  const uniqueSources = Array.from(new Set(passages.map((p) => p.sourceId)));

  return (
    <article
      aria-label="Assistant response"
      className="animate-fade-in-up flex items-start gap-3.5"
    >
      <div
        aria-hidden="true"
        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-800 shadow-xs dark:border-[#383838] dark:bg-[#2b2b2b] dark:text-sky-400"
      >
        {message.modeUsed === 'ai' ? (
          <Cpu className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
        ) : (
          <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#9a9a9a]">
          <span className="font-semibold text-slate-800 dark:text-[#ececec]">
            OpenKnowledge
          </span>
          <span>·</span>
          <span>
            {message.modeUsed === 'ai' ? 'In-Browser AI' : 'Fast Extractive'}
          </span>
          {message.intent && (
            <>
              <span>·</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-[#2d2d2d] dark:text-[#cfcfcf]">
                {INTENT_LABELS[message.intent]}
              </span>
            </>
          )}
          {isRevealing && (
            <button
              type="button"
              onClick={() => setRevealedChars(message.content.length)}
              className="ml-auto text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Show full answer
            </button>
          )}
        </div>

        {message.fallbackNotice && (
          <div
            role="status"
            className="mb-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{message.fallbackNotice}</span>
          </div>
        )}

        <div
          className="markdown-body text-slate-900 dark:text-[#ececec]"
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />

        {citations.length > 0 && !isRevealing && (
          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {citations.map((cite) => (
              <a
                key={cite.passageId}
                href={cite.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-sky-400 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#3b3b3b] dark:bg-[#2a2a2a] dark:text-[#e2e2e2] dark:hover:border-sky-500 dark:hover:bg-[#333]"
              >
                <span className="font-semibold text-sky-700 dark:text-sky-400">
                  [{cite.index}]
                </span>
                <span className="max-w-[190px] truncate">{cite.title}</span>
                <ExternalLink className="h-3 w-3 shrink-0 opacity-65" aria-hidden="true" />
              </a>
            ))}
          </div>
        )}

        {/* ChatGPT-style Action Bar & Sources Pill */}
        {!isRevealing && (
          <div className="mt-3 flex flex-wrap items-center gap-1">
            {passages.length > 0 && (
              <button
                type="button"
                aria-expanded={sourcesOpen}
                onClick={() => setSourcesOpen((prev) => !prev)}
                className="mr-1 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#3a3a3a] dark:bg-[#2a2a2a] dark:text-[#e5e5e5] dark:hover:bg-[#343434]"
              >
                <span className="flex -space-x-1" aria-hidden="true">
                  {uniqueSources.slice(0, 4).map((srcId) => (
                    <span
                      key={srcId}
                      className={`h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-[#2a2a2a] ${SOURCE_DOT_COLORS[srcId]}`}
                    />
                  ))}
                </span>
                <span>
                  {sourcesOpen ? 'Hide' : 'Sources'} ({passages.length})
                </span>
                {sourcesOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => handleCopy('md')}
              aria-label="Copy answer as Markdown with citations"
              title="Copy Markdown"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-600 dark:text-[#9c9c9c] dark:hover:bg-[#2d2d2d] dark:hover:text-white"
            >
              {copiedType === 'md' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Copied MD</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy MD</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleCopy('txt')}
              aria-label="Copy answer as plain text with citations"
              title="Copy plain text"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-600 dark:text-[#9c9c9c] dark:hover:bg-[#2d2d2d] dark:hover:text-white"
            >
              {copiedType === 'txt' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Copied Text</span>
                </>
              ) : (
                <>
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Text</span>
                </>
              )}
            </button>

            {onRegenerate && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onRegenerate(message.id)}
                aria-label="Regenerate live answer"
                title="Refresh live sources and regenerate"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-600 dark:text-[#9c9c9c] dark:hover:bg-[#2d2d2d] dark:hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Regenerate</span>
              </button>
            )}

            <div className="ml-auto flex items-center gap-0.5">
              <button
                type="button"
                aria-label="Mark answer helpful"
                aria-pressed={feedback === 'up'}
                onClick={() => setFeedback((f) => (f === 'up' ? null : 'up'))}
                className={`rounded-lg p-1.5 transition focus-visible:outline-2 focus-visible:outline-sky-600 ${
                  feedback === 'up'
                    ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#2d2d2d] dark:hover:text-white'
                }`}
              >
                <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Mark answer needs improvement"
                aria-pressed={feedback === 'down'}
                onClick={() => setFeedback((f) => (f === 'down' ? null : 'down'))}
                className={`rounded-lg p-1.5 transition focus-visible:outline-2 focus-visible:outline-sky-600 ${
                  feedback === 'down'
                    ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#2d2d2d] dark:hover:text-white'
                }`}
              >
                <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Per-Source Status Strip */}
        {statuses.length > 0 && !isRevealing && (
          <div
            aria-label="Knowledge source retrieval status"
            className="mt-2.5 flex flex-wrap items-center gap-1.5"
          >
            {statuses.map((st) => (
              <SourceStatusPill key={st.sourceId} status={st} />
            ))}
          </div>
        )}

        {/* Expandable Cited Source Cards */}
        {sourcesOpen && passages.length > 0 && (
          <div className="animate-fade-in-up mt-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-[#363636] dark:bg-[#1c1c1c]">
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#d4d4d4]">
              <BookOpen className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <span>Retrieved Open-Knowledge Cards ({passages.length})</span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {passages.map((passage, idx) => (
                <div
                  key={passage.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 dark:border-[#333] dark:bg-[#262626]"
                >
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <SourceBadge sourceId={passage.sourceId} />
                      <span className="text-[11px] font-medium text-slate-500 dark:text-[#9c9c9c]">
                        #{idx + 1}
                        {typeof passage.score === 'number' ? ` · BM25 ${passage.score.toFixed(2)}` : ''}
                      </span>
                    </div>
                    <a
                      href={passage.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900 hover:text-sky-700 hover:underline dark:text-[#ececec] dark:hover:text-sky-400"
                    >
                      {passage.title}
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#c7c7c7]">
                      {passage.snippet}
                    </p>
                  </div>
                  <div className="mt-2 border-t border-slate-100 pt-1.5 text-[11px] text-slate-500 dark:border-[#363636] dark:text-[#9a9a9a]">
                    License: {passage.license}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Contextual Follow-up Chips */}
        {followUps.length > 0 && !isRevealing && onFollowUp && (
          <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
            {followUps.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isBusy}
                onClick={() => onFollowUp(chip)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-400 hover:bg-sky-50/60 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#383838] dark:bg-[#2a2a2a] dark:text-[#dcdcdc] dark:hover:border-sky-500 dark:hover:bg-[#333]"
              >
                <CornerDownRight className="h-3 w-3 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>{chip}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
