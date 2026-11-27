import type { RetrievedPassage } from '../types/knowledge';
import { fetchJson } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface OpenAlexWork {
  readonly id: string;
  readonly title?: string;
  readonly publication_year?: number;
  readonly cited_by_count?: number;
  readonly doi?: string;
  readonly open_access?: { readonly oa_url?: string };
  readonly primary_location?: {
    readonly landing_page_url?: string;
    readonly source?: { readonly display_name?: string };
  };
  readonly authorships?: ReadonlyArray<{
    readonly author?: { readonly display_name?: string };
  }>;
  readonly abstract_inverted_index?: Readonly<Record<string, readonly number[]>>;
}

interface OpenAlexResponse {
  readonly results?: readonly OpenAlexWork[];
}

export function reconstructOpenAlexAbstract(
  invertedIndex: Readonly<Record<string, readonly number[]>> | undefined,
  maxLength = 420,
): string {
  if (!invertedIndex) return '';
  const positioned: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    for (const pos of positions) {
      positioned.push([pos, word]);
    }
  }
  if (positioned.length === 0) return '';
  positioned.sort((a, b) => a[0] - b[0]);
  const full = positioned.map(([, w]) => w).join(' ').trim();
  if (full.length <= maxLength) return full;
  return `${full.slice(0, maxLength - 1).trimEnd()}…`;
}

export const openalexAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.openalex,
  async search(query, context) {
    const params = new URLSearchParams({
      search: query,
      'per-page': '4',
      select:
        'id,title,publication_year,cited_by_count,doi,primary_location,authorships,abstract_inverted_index,open_access',
    });

    const data = await fetchJson<OpenAlexResponse>(
      `https://api.openalex.org/works?${params.toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    const passages: RetrievedPassage[] = [];
    for (const work of data?.results ?? []) {
      const title = work.title?.trim();
      if (!title) continue;

      const authors = (work.authorships ?? [])
        .map((a) => a.author?.display_name)
        .filter((name): name is string => Boolean(name));
      const authorSummary =
        authors.length > 3
          ? `${authors.slice(0, 3).join(', ')} et al.`
          : authors.join(', ');

      const venue = work.primary_location?.source?.display_name;
      const abstract = reconstructOpenAlexAbstract(work.abstract_inverted_index);

      const headerParts = [
        authorSummary,
        work.publication_year ? String(work.publication_year) : '',
        venue ?? '',
        typeof work.cited_by_count === 'number'
          ? `${work.cited_by_count.toLocaleString('en-US')} citations`
          : '',
      ].filter(Boolean);

      const snippet = abstract
        ? `${headerParts.join(' • ')} — ${abstract}`
        : `${headerParts.join(' • ')}. Scholarly work indexed in OpenAlex.`;

      const url =
        work.open_access?.oa_url ??
        work.doi ??
        work.primary_location?.landing_page_url ??
        work.id;

      passages.push({
        id: `openalex:${work.id}`,
        sourceId: 'openalex',
        sourceName: SOURCE_CATALOG.openalex.name,
        title,
        snippet,
        url,
        license: SOURCE_CATALOG.openalex.license,
        publishedAt: work.publication_year ? String(work.publication_year) : undefined,
        metadata: {
          ...(work.publication_year ? { year: work.publication_year } : {}),
          ...(typeof work.cited_by_count === 'number'
            ? { citations: work.cited_by_count }
            : {}),
          ...(venue ? { venue } : {}),
          ...(authorSummary ? { authors: authorSummary } : {}),
        },
      });
    }

    return passages;
  },
};
