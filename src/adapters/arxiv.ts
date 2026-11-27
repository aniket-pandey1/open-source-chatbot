import { rankAndDeduplicatePassages, tokenize } from '../engine/bm25';
import type { RetrievedPassage } from '../types/knowledge';
import { fetchSameOriginText } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

let cachedSnapshotPassages: RetrievedPassage[] | null = null;

function getSnapshotUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}data/arxiv-snapshot.xml`;
}

export function clearArxivMemoryCache(): void {
  cachedSnapshotPassages = null;
}

/**
 * Loads the GitHub Actions pre-indexed arXiv Atom XML snapshot published alongside
 * the static site (avoiding browser CORS blocks on export.arxiv.org) and parses
 * the Atom XML feed off the main thread in the Web Worker.
 */
export const arxivAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.arxiv,
  async search(query, context) {
    if (!cachedSnapshotPassages) {
      const xml = await fetchSameOriginText(getSnapshotUrl(), {
        timeoutMs: context.timeoutMs,
        signal: context.signal,
        headers: {
          Accept: 'application/atom+xml, application/xml, text/xml',
        },
      });
      cachedSnapshotPassages = await context.parseArxivXml(xml);
    }

    const queryTokens = tokenize(query);
    if (queryTokens.length === 0) {
      return cachedSnapshotPassages.slice(0, 4);
    }

    const matching = cachedSnapshotPassages.filter((entry) => {
      const haystack = `${entry.title} ${entry.snippet}`.toLowerCase();
      return queryTokens.some((token) => haystack.includes(token));
    });

    if (matching.length === 0) {
      return [];
    }

    return rankAndDeduplicatePassages(query, matching, { maxResults: 4 });
  },
};
