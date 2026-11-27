import type { KnowledgeAdapter } from './types';
import { searchMediaWiki } from './mediawiki';
import { SOURCE_CATALOG } from './registry';

function cleanTravelQuery(raw: string): string {
  const cleaned = raw
    .replace(
      /\b(travel\s+guide\s+(?:to|for)|things\s+to\s+do\s+in|visiting|visit|itinerary\s+for|tourist\s+attractions\s+in|guide\s+to)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || raw;
}

export const wikivoyageAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.wikivoyage,
  async search(query, context) {
    return searchMediaWiki(
      {
        sourceId: 'wikivoyage',
        apiEndpoint: 'https://en.wikivoyage.org/w/api.php',
        pageBaseUrl: 'https://en.wikivoyage.org',
        limit: 3,
        exchars: 680,
        fallbackToListSearch: true,
      },
      cleanTravelQuery(query),
      context.timeoutMs,
      context.signal,
    );
  },
};
