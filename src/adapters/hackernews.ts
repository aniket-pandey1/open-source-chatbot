import { tokenize } from '../engine/bm25';
import type { RetrievedPassage } from '../types/knowledge';
import { fetchJson, stripHtmlToText } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface HnHit {
  readonly objectID: string;
  readonly title?: string;
  readonly url?: string;
  readonly story_text?: string;
  readonly author?: string;
  readonly points?: number;
  readonly num_comments?: number;
  readonly created_at?: string;
}

interface HnSearchResponse {
  readonly hits?: readonly HnHit[];
}

const HN_FILLER = new Set(['latest', 'recent', 'breaking', 'news', 'handle', 'how', 'use']);

export const hackernewsAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.hackernews,
  async search(query, context) {
    const tokens = tokenize(query).filter((t) => !HN_FILLER.has(t));
    const focused = tokens.slice(0, 3).join(' ') || query;

    let data = await fetchJson<HnSearchResponse>(
      `https://hn.algolia.com/api/v1/search?${new URLSearchParams({
        query: focused,
        tags: 'story',
        hitsPerPage: '4',
      }).toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    if ((!data?.hits || data.hits.length === 0) && tokens.length >= 2) {
      data = await fetchJson<HnSearchResponse>(
        `https://hn.algolia.com/api/v1/search?${new URLSearchParams({
          query: tokens.slice(0, 2).join(' '),
          tags: 'story',
          hitsPerPage: '4',
        }).toString()}`,
        { timeoutMs: context.timeoutMs, signal: context.signal },
      );
    }

    const passages: RetrievedPassage[] = [];
    for (const hit of data?.hits ?? []) {
      const title = hit.title?.trim();
      if (!title) continue;

      const hnThreadUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
      const targetUrl =
        hit.url && hit.url.startsWith('https://') ? hit.url : hnThreadUrl;

      const body = hit.story_text ? stripHtmlToText(hit.story_text, 280) : '';
      const dateLabel = hit.created_at ? hit.created_at.slice(0, 10) : '';
      const meta = [
        typeof hit.points === 'number' ? `${hit.points} points` : '',
        typeof hit.num_comments === 'number'
          ? `${hit.num_comments} comments`
          : '',
        hit.author ? `by ${hit.author}` : '',
        dateLabel,
      ]
        .filter(Boolean)
        .join(' • ');

      passages.push({
        id: `hackernews:${hit.objectID}`,
        sourceId: 'hackernews',
        sourceName: SOURCE_CATALOG.hackernews.name,
        title,
        snippet: body ? `${meta} — ${body}` : `${meta}. Hacker News discussion.`,
        url: targetUrl,
        license: SOURCE_CATALOG.hackernews.license,
        publishedAt: dateLabel || undefined,
        metadata: {
          ...(typeof hit.points === 'number' ? { points: hit.points } : {}),
          ...(typeof hit.num_comments === 'number'
            ? { comments: hit.num_comments }
            : {}),
        },
      });
    }

    return passages;
  },
};
