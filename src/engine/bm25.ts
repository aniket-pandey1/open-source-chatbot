import type { RetrievedPassage } from '../types/knowledge';

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from',
  'has', 'he', 'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that',
  'the', 'to', 'was', 'were', 'what', 'when', 'where', 'which', 'who',
  'will', 'with', 'how', 'why', 'can', 'could', 'would', 'should', 'do',
  'does', 'did', 'about', 'tell', 'me', 'explain', 'please', 'find',
]);

export function tokenize(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
  return rawTokens;
}

function jaccardSimilarity(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface RankOptions {
  readonly k1?: number;
  readonly b?: number;
  readonly maxResults?: number;
  readonly dedupThreshold?: number;
}

/**
 * Ranks retrieved passages client-side using BM25 + title overlap bonus,
 * discarding empty stubs and near-duplicate snippets.
 */
export function rankAndDeduplicatePassages(
  query: string,
  passages: readonly RetrievedPassage[],
  options: RankOptions = {},
): RetrievedPassage[] {
  const k1 = options.k1 ?? 1.5;
  const b = options.b ?? 0.75;
  const maxResults = options.maxResults ?? 12;
  const dedupThreshold = options.dedupThreshold ?? 0.75;

  const validPassages = passages.filter(
    (p) => p.title.trim().length > 0 && p.snippet.trim().length >= 12,
  );
  if (validPassages.length === 0) return [];

  const queryTokens = tokenize(query);
  const normalizedQueryLower = query.trim().toLowerCase();

  const docTokenLists = validPassages.map((p) => {
    const titleTokens = tokenize(p.title);
    const snippetTokens = tokenize(p.snippet);
    // Weight title terms 2x inside the BM25 bag of words
    return [...titleTokens, ...titleTokens, ...snippetTokens];
  });

  const totalLength = docTokenLists.reduce((sum, tokens) => sum + tokens.length, 0);
  const avgDocLength = totalLength / validPassages.length || 1;
  const docCount = validPassages.length;

  // Document frequency per query term
  const df = new Map<string, number>();
  for (const term of new Set(queryTokens)) {
    let count = 0;
    for (const tokens of docTokenLists) {
      if (tokens.includes(term)) count += 1;
    }
    df.set(term, count);
  }

  const scored: Array<{ passage: RetrievedPassage; score: number; snippetTokens: string[] }> =
    validPassages.map((passage, idx) => {
      const docTokens = docTokenLists[idx] ?? [];
      const docLen = docTokens.length || 1;

      const tfMap = new Map<string, number>();
      for (const token of docTokens) {
        tfMap.set(token, (tfMap.get(token) ?? 0) + 1);
      }

      let bm25Score = 0;
      for (const term of queryTokens) {
        const tf = tfMap.get(term) ?? 0;
        if (tf === 0) continue;
        const termDf = df.get(term) ?? 0;
        const idf = Math.log(1 + (docCount - termDf + 0.5) / (termDf + 0.5));
        const denom = tf + k1 * (1 - b + (b * docLen) / avgDocLength);
        bm25Score += idf * ((tf * (k1 + 1)) / denom);
      }

      // Bonus for exact title match or exact phrase match in title
      const titleLower = passage.title.toLowerCase();
      if (normalizedQueryLower.length > 2) {
        if (titleLower === normalizedQueryLower) {
          bm25Score += 4.5;
        } else if (titleLower.startsWith(`${normalizedQueryLower} (`) || titleLower.startsWith(`${normalizedQueryLower}:`)) {
          bm25Score += 3.5;
        } else if (titleLower.includes(normalizedQueryLower)) {
          bm25Score += 1.5;
        }
      }

      // Small tie-breaker boost for live-data adapters when directly matching intent
      if (passage.sourceId === 'openmeteo' || passage.sourceId === 'dictionary') {
        bm25Score += 0.5;
      }

      return {
        passage: {
          ...passage,
          score: Number(bm25Score.toFixed(4)),
        },
        score: bm25Score,
        snippetTokens: tokenize(`${passage.title} ${passage.snippet}`),
      };
    });

  scored.sort((a, bItem) => bItem.score - a.score);

  const selected: RetrievedPassage[] = [];
  const selectedTokens: string[][] = [];
  const seenUrls = new Set<string>();

  for (const candidate of scored) {
    if (seenUrls.has(candidate.passage.url)) continue;

    const isNearDuplicate = selectedTokens.some(
      (existing) => jaccardSimilarity(existing, candidate.snippetTokens) >= dedupThreshold,
    );
    if (isNearDuplicate) continue;

    seenUrls.add(candidate.passage.url);
    selected.push(candidate.passage);
    selectedTokens.push(candidate.snippetTokens);

    if (selected.length >= maxResults) break;
  }

  return selected;
}
