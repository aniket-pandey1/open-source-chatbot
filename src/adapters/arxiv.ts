import { fetchText } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

export const arxivAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.arxiv,
  async search(query, context) {
    const params = new URLSearchParams({
      search_query: `all:${query}`,
      start: '0',
      max_results: '4',
    });

    const xml = await fetchText(
      `https://export.arxiv.org/api/query?${params.toString()}`,
      {
        timeoutMs: context.timeoutMs,
        signal: context.signal,
        headers: {
          Accept: 'application/atom+xml, application/xml, text/xml',
        },
      },
    );

    return context.parseArxivXml(xml);
  },
};
