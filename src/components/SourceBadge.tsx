import { AlertTriangle, CheckCircle2, Clock, MinusCircle, Zap } from 'lucide-react';
import { SOURCE_CATALOG } from '../adapters/registry';
import type { SourceFetchStatus, SourceId } from '../types/knowledge';

const SOURCE_BADGE_COLORS: Readonly<Record<SourceId, string>> = {
  wikipedia:
    'bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
  wikidata:
    'bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
  wikivoyage:
    'bg-teal-100 text-teal-900 border-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800',
  wikisource:
    'bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
  wiktionary:
    'bg-violet-100 text-violet-900 border-violet-200 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-800',
  wikiquote:
    'bg-yellow-100 text-yellow-900 border-yellow-200 dark:bg-yellow-950/60 dark:text-yellow-200 dark:border-yellow-800',
  wikibooks:
    'bg-lime-100 text-lime-900 border-lime-200 dark:bg-lime-950/60 dark:text-lime-200 dark:border-lime-800',
  wikinews:
    'bg-blue-100 text-blue-900 border-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800',
  openalex:
    'bg-indigo-100 text-indigo-900 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800',
  crossref:
    'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-200 dark:bg-fuchsia-950/60 dark:text-fuchsia-200 dark:border-fuchsia-800',
  arxiv:
    'bg-rose-100 text-rose-900 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
  openlibrary:
    'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700',
  gutendex:
    'bg-stone-100 text-stone-900 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-700',
  stackexchange:
    'bg-orange-100 text-orange-900 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800',
  hackernews:
    'bg-orange-100 text-orange-950 border-orange-300 dark:bg-orange-950/70 dark:text-orange-200 dark:border-orange-700',
  dictionary:
    'bg-purple-100 text-purple-900 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800',
  openmeteo:
    'bg-cyan-100 text-cyan-900 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-200 dark:border-cyan-800',
  worldbank:
    'bg-emerald-100 text-emerald-950 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700',
  spaceflight:
    'bg-slate-200 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600',
};

export function SourceBadge({ sourceId }: { readonly sourceId: SourceId }) {
  const meta = SOURCE_CATALOG[sourceId];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${SOURCE_BADGE_COLORS[sourceId]}`}
    >
      {meta.name}
    </span>
  );
}

export function SourceStatusPill({ status }: { readonly status: SourceFetchStatus }) {
  if (status.status === 'cached') {
    return (
      <span
        title={`Served from IndexedDB cache (${status.resultCount} results)`}
        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
      >
        <Zap className="h-3 w-3" aria-hidden="true" />
        {status.sourceName} · {status.resultCount} cached
      </span>
    );
  }

  if (status.status === 'success') {
    return (
      <span
        title={`Retrieved ${status.resultCount} results in ${status.latencyMs}ms`}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
      >
        <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        {status.sourceName} · {status.resultCount} ({status.latencyMs}ms)
      </span>
    );
  }

  if (status.status === 'empty') {
    return (
      <span
        title={`No results (${status.latencyMs}ms)`}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
      >
        <MinusCircle className="h-3 w-3" aria-hidden="true" />
        {status.sourceName} · 0 hits
      </span>
    );
  }

  if (status.status === 'timeout') {
    return (
      <span
        title={status.errorMessage}
        className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
      >
        <Clock className="h-3 w-3" aria-hidden="true" />
        {status.sourceName} · timeout
      </span>
    );
  }

  if (status.status === 'rate_limited') {
    return (
      <span
        title={status.errorMessage}
        className="inline-flex items-center gap-1 rounded-md border border-orange-300 bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200"
      >
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        {status.sourceName} · 429 rate limit
      </span>
    );
  }

  return (
    <span
      title={status.errorMessage}
      className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
    >
      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
      {status.sourceName} · error
    </span>
  );
}
