import type { KnowledgeAdapter } from './types';
import { searchMediaWiki } from './mediawiki';
import { SOURCE_CATALOG } from './registry';

export const wikisourceAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.wikisource,
  async search(query, context) {
    return searchMediaWiki(
      {
        sourceId: 'wikisource',
        apiEndpoint: 'https://en.wikisource.org/w/api.php',
        pageBaseUrl: 'https://en.wikisource.org',
        limit: 4,
        exchars: 640,
        fallbackToListSearch: true,
      },
      query,
      context.timeoutMs,
      context.signal,
    );
  },
};
