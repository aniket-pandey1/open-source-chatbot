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

export const stackexchangeAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.stackexchange,
  async search(query, context) {
    const params = new URLSearchParams({
      order: 'desc',
      sort: 'relevance',
      q: query,
      site: 'stackoverflow',
      pagesize: '4',
      filter: 'withbody',
    });

    const data = await fetchJson<StackExchangeResponse>(
      `https://api.stackexchange.com/2.3/search/advanced?${params.toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    if (data?.error_id === 502 || (data?.backoff && (!data.items || data.items.length === 0))) {
      throw new RateLimitError(
        data.error_message ?? 'Stack Exchange API requested backoff.',
        data.backoff,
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
