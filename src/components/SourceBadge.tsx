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
  openalex:
    'bg-indigo-100 text-indigo-900 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800',
  stackexchange:
    'bg-orange-100 text-orange-900 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800',
  dictionary:
    'bg-purple-100 text-purple-900 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800',
  openmeteo:
    'bg-cyan-100 text-cyan-900 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-200 dark:border-cyan-800',
  arxiv:
    'bg-rose-100 text-rose-900 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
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
