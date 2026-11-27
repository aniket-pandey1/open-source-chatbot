import type { RetrievedPassage } from '../types/knowledge';
import { fetchJson, stripHtmlToText } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface CrossrefAuthor {
  readonly given?: string;
  readonly family?: string;
}

interface CrossrefWork {
  readonly DOI?: string;
  readonly URL?: string;
  readonly title?: readonly string[];
  readonly author?: readonly CrossrefAuthor[];
  readonly 'container-title'?: readonly string[];
  readonly 'is-referenced-by-count'?: number;
  readonly abstract?: string;
  readonly 'published-print'?: { readonly 'date-parts'?: readonly (readonly number[])[] };
  readonly 'published-online'?: { readonly 'date-parts'?: readonly (readonly number[])[] };
  readonly created?: { readonly 'date-parts'?: readonly (readonly number[])[] };
}

interface CrossrefResponse {
  readonly message?: {
    readonly items?: readonly CrossrefWork[];
  };
}

function extractYear(work: CrossrefWork): number | undefined {
  return (
    work['published-print']?.['date-parts']?.[0]?.[0] ??
    work['published-online']?.['date-parts']?.[0]?.[0] ??
    work.created?.['date-parts']?.[0]?.[0]
  );
}

export const crossrefAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.crossref,
  async search(query, context) {
    const params = new URLSearchParams({
      query,
      rows: '4',
      select:
        'DOI,title,author,published-print,published-online,created,container-title,is-referenced-by-count,abstract,URL',
    });

    const data = await fetchJson<CrossrefResponse>(
      `https://api.crossref.org/works?${params.toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    const passages: RetrievedPassage[] = [];
    for (const item of data?.message?.items ?? []) {
      const title = item.title?.[0]?.trim();
      if (!title) continue;

      const authors = (item.author ?? [])
        .map((a) => [a.given, a.family].filter(Boolean).join(' ').trim())
        .filter(Boolean);
      const authorSummary =
        authors.length > 3
          ? `${authors.slice(0, 3).join(', ')} et al.`
          : authors.join(', ');

      const year = extractYear(item);
      const venue = item['container-title']?.[0]?.trim();
      const citations = item['is-referenced-by-count'];
      const cleanAbstract = item.abstract
        ? stripHtmlToText(item.abstract, 360)
        : '';

      const metaParts = [
        authorSummary,
        year ? String(year) : '',
        venue ?? '',
        typeof citations === 'number'
          ? `${citations.toLocaleString('en-US')} citations`
          : '',
      ].filter(Boolean);

      const snippet = cleanAbstract
        ? `${metaParts.join(' • ')} — ${cleanAbstract}`
        : `${metaParts.join(' • ')}. DOI scholarly record via Crossref.`;

      const url = item.DOI
        ? `https://doi.org/${encodeURIComponent(item.DOI)}`
        : (item.URL ?? 'https://www.crossref.org');

      passages.push({
        id: `crossref:${item.DOI ?? title}`,
        sourceId: 'crossref',
        sourceName: SOURCE_CATALOG.crossref.name,
        title,
        snippet,
        url,
        license: SOURCE_CATALOG.crossref.license,
        publishedAt: year ? String(year) : undefined,
        metadata: {
          ...(year ? { year } : {}),
          ...(typeof citations === 'number' ? { citations } : {}),
          ...(venue ? { venue } : {}),
          ...(authorSummary ? { authors: authorSummary } : {}),
        },
      });
    }

    return passages;
  },
};
