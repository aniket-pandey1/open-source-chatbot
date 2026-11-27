import type { KnowledgeAdapter } from './types';
import { searchMediaWiki } from './mediawiki';
import { SOURCE_CATALOG } from './registry';

export const wikipediaAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.wikipedia,
  async search(query, context) {
    return searchMediaWiki(
      {
        sourceId: 'wikipedia',
        apiEndpoint: 'https://en.wikipedia.org/w/api.php',
        pageBaseUrl: 'https://en.wikipedia.org',
        limit: 4,
        exchars: 700,
        fallbackToListSearch: true,
      },
      query,
      context.timeoutMs,
      context.signal,
    );
  },
};
