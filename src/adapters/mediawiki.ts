import type { RetrievedPassage, SourceId } from '../types/knowledge';
import { fetchJson, stripHtmlToText } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface MediaWikiGeneratorPage {
  readonly pageid: number;
  readonly title: string;
  readonly extract?: string;
  readonly fullurl?: string;
  readonly index?: number;
}

interface MediaWikiSearchHit {
  readonly pageid: number;
  readonly title: string;
  readonly snippet?: string;
}

interface MediaWikiQueryResponse {
  readonly query?: {
    readonly pages?: Record<string, MediaWikiGeneratorPage>;
    readonly search?: readonly MediaWikiSearchHit[];
  };
}

export type MediaWikiSourceId = Extract<
  SourceId,
  | 'wikipedia'
  | 'wikivoyage'
  | 'wikisource'
  | 'wiktionary'
  | 'wikiquote'
  | 'wikibooks'
  | 'wikinews'
>;

export interface MediaWikiConfig {
  readonly sourceId: MediaWikiSourceId;
  readonly apiEndpoint: string;
  readonly pageBaseUrl: string;
  readonly limit?: number;
  readonly exchars?: number;
  readonly fallbackToListSearch?: boolean;
  readonly transformQuery?: (rawQuery: string) => string;
}

export async function searchMediaWiki(
  config: MediaWikiConfig,
  query: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<RetrievedPassage[]> {
  const metadata = SOURCE_CATALOG[config.sourceId];
  const limit = config.limit ?? 4;
  const exchars = config.exchars ?? 650;
  const effectiveQuery = config.transformQuery ? config.transformQuery(query) : query;

  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: effectiveQuery,
    gsrlimit: String(limit),
    prop: 'extracts|info',
    inprop: 'url',
    exintro: '1',
    explaintext: '1',
    exchars: String(exchars),
    format: 'json',
    origin: '*',
  });

  const data = await fetchJson<MediaWikiQueryResponse>(
    `${config.apiEndpoint}?${params.toString()}`,
    { timeoutMs, signal },
  );

  const pagesObj = data?.query?.pages;
  const passages: RetrievedPassage[] = [];

  if (pagesObj) {
    const pages = Object.values(pagesObj).sort(
      (a, b) => (a.index ?? 999) - (b.index ?? 999),
    );
    for (const page of pages) {
      const snippet = page.extract?.trim() ?? '';
      if (!snippet) continue;
      const url =
        page.fullurl ??
        `${config.pageBaseUrl}/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;
      passages.push({
        id: `${config.sourceId}:${page.pageid}`,
        sourceId: config.sourceId,
        sourceName: metadata.name,
        title: page.title,
        snippet,
        url,
        license: metadata.license,
      });
    }
  }

  if (passages.length === 0 && config.fallbackToListSearch) {
    const searchParams = new URLSearchParams({
      action: 'query',
      list: 'search',
      srsearch: effectiveQuery,
      srlimit: String(limit),
      format: 'json',
      origin: '*',
    });
    const listData = await fetchJson<MediaWikiQueryResponse>(
      `${config.apiEndpoint}?${searchParams.toString()}`,
      { timeoutMs, signal },
    );
    for (const hit of listData?.query?.search ?? []) {
      const cleaned = stripHtmlToText(hit.snippet ?? '', 420);
      if (!cleaned) continue;
      passages.push({
        id: `${config.sourceId}:${hit.pageid}`,
        sourceId: config.sourceId,
        sourceName: metadata.name,
        title: hit.title,
        snippet: cleaned,
        url: `${config.pageBaseUrl}/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`,
        license: metadata.license,
      });
    }
  }

  return passages;
}

export function createMediaWikiAdapter(config: MediaWikiConfig): KnowledgeAdapter {
  return {
    metadata: SOURCE_CATALOG[config.sourceId],
    async search(query, context) {
      return searchMediaWiki(config, query, context.timeoutMs, context.signal);
    },
  };
}
