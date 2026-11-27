import { tokenize } from '../engine/bm25';
import type { RetrievedPassage } from '../types/knowledge';
import { decodeEntities, fetchJson, RateLimitError, stripHtmlToText } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface StackExchangeItem {
  readonly question_id: number;
  readonly title: string;
  readonly link: string;
  readonly score: number;
  readonly answer_count: number;
  readonly is_answered: boolean;
  readonly tags?: readonly string[];
  readonly body?: string;
}

interface StackExchangeResponse {
  readonly items?: readonly StackExchangeItem[];
  readonly backoff?: number;
  readonly error_id?: number;
  readonly error_message?: string;
}

const GENERIC_DEV_VERBS = new Set([
  'handle',
  'handling',
  'fix',
  'fixing',
  'use',
  'using',
  'implement',
  'implementing',
  'solve',
  'configure',
  'create',
  'make',
  'build',
  'write',
  'work',
  'working',
  'issue',
  'problem',
]);

export function buildStackExchangeQuery(rawQuery: string): string {
  const tokens = tokenize(rawQuery);
  const specific = tokens.filter((t) => !GENERIC_DEV_VERBS.has(t));
  const chosen = specific.length >= 2 ? specific : tokens;
  if (chosen.length === 0) return rawQuery.trim();
  // Singularize simple trailing 's' on long technical nouns (e.g. timeouts -> timeout)
  const refined = chosen.slice(0, 3).map((term) =>
    term.length > 5 && term.endsWith('s') && !term.endsWith('ss')
      ? term.slice(0, -1)
      : term,
  );
  return refined.join(' ');
}

async function queryStackOverflow(
  q: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<StackExchangeResponse | null> {
  const params = new URLSearchParams({
    order: 'desc',
    sort: 'relevance',
    q,
    site: 'stackoverflow',
    pagesize: '4',
    filter: 'withbody',
  });

  const data = await fetchJson<StackExchangeResponse>(
    `https://api.stackexchange.com/2.3/search/advanced?${params.toString()}`,
    { timeoutMs, signal },
  );

  if (data?.error_id === 502 || (data?.backoff && (!data.items || data.items.length === 0))) {
    throw new RateLimitError(
      data.error_message ?? 'Stack Exchange API requested backoff.',
      data.backoff,
    );
  }

  return data;
}

export const stackexchangeAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.stackexchange,
  async search(query, context) {
    const focusedQuery = buildStackExchangeQuery(query);
    let data = await queryStackOverflow(focusedQuery, context.timeoutMs, context.signal);

    // If 3 terms were too strict, retry with the top 2 terms
    const terms = focusedQuery.split(/\s+/).filter(Boolean);
    if ((!data?.items || data.items.length === 0) && terms.length > 2) {
      data = await queryStackOverflow(
        terms.slice(0, 2).join(' '),
        context.timeoutMs,
        context.signal,
      );
    }

    const passages: RetrievedPassage[] = [];
    for (const item of data?.items ?? []) {
      const title = decodeEntities(item.title).trim();
      const bodyPreview = stripHtmlToText(item.body ?? '', 380);
      const tags = (item.tags ?? []).slice(0, 4).join(', ');
      const statusLabel = item.is_answered
        ? `${item.answer_count} answers (accepted/answered)`
        : `${item.answer_count} answers`;
      const metaPrefix = `Score: ${item.score} • ${statusLabel}${tags ? ` • Tags: ${tags}` : ''}`;
      const snippet = bodyPreview ? `${metaPrefix} — ${bodyPreview}` : metaPrefix;

      passages.push({
        id: `stackexchange:${item.question_id}`,
        sourceId: 'stackexchange',
        sourceName: SOURCE_CATALOG.stackexchange.name,
        title,
        snippet,
        url: item.link,
        license: SOURCE_CATALOG.stackexchange.license,
        metadata: {
          score: item.score,
          answers: item.answer_count,
        },
      });
    }

    return passages;
  },
};
