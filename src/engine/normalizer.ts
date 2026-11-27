import type { ChatMessage, NormalizedQuery } from '../types/knowledge';
import { tokenize } from './bm25';

const FILLER_PATTERNS: readonly RegExp[] = [
  /^(?:hey|hi|hello)[,!\s]+/i,
  /^(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:tell\s+me\s+about|explain|summarize|find|look\s+up|search\s+for|describe)\s+/i,
  /^(?:please\s+)?(?:tell\s+me\s+about|explain|summarize|describe|search\s+for|look\s+up)\s+/i,
  /^(?:latest|recent|breaking|current)\s+/i,
  /^(?:what\s+(?:is|are)\s+(?:the|a|an)?\s*)/i,
  /^(?:how\s+(?:to|do\s+i|can\s+i|should\s+i)\s+(?:handle|fix|use|implement|solve|configure|make|create|write|build)?\s*)/i,
  /^(?:who\s+(?:is|was|are|were)\s+)/i,
  /^(?:where\s+(?:is|are)\s+)/i,
  /^(?:when\s+(?:was|did|is)\s+)/i,
  /^(?:i\s+want\s+to\s+know\s+about\s+)/i,
];

const FOLLOW_UP_PRONOUN_OR_CUE =
  /\b(it|its|they|their|them|that|those|this|these|he|she|his|her|more|else|also|another)\b/i;

export function normalizeQuery(
  rawQuery: string,
  history: readonly ChatMessage[] = [],
): NormalizedQuery {
  const raw = rawQuery.trim();
  let stripped = raw;

  for (const pattern of FILLER_PATTERNS) {
    const next = stripped.replace(pattern, '').trim();
    if (next.length >= 2) {
      stripped = next;
    }
  }

  stripped = stripped.replace(/[?!.]+$/g, '').trim();
  const baseNormalized = stripped.length > 0 ? stripped : raw;
  const keywords = tokenize(baseNormalized);

  // Detect short or referential follow-up turns and enrich search query with prior user topic
  const isShortOrReferential =
    history.length > 0 &&
    (keywords.length <= 3 && FOLLOW_UP_PRONOUN_OR_CUE.test(raw));

  let searchQuery = baseNormalized;
  let isFollowUp = false;

  if (isShortOrReferential) {
    const previousUserMsgs = [...history]
      .reverse()
      .filter((msg) => msg.role === 'user');
    const lastUser = previousUserMsgs[0];
    if (lastUser) {
      const priorKeywords = tokenize(lastUser.content).slice(0, 4);
      const merged = Array.from(
        new Set([...priorKeywords, ...keywords]),
      ).join(' ');
      if (merged.length > 0 && merged !== baseNormalized.toLowerCase()) {
        searchQuery = merged;
        isFollowUp = true;
      }
    }
  }

  return {
    raw,
    normalized: baseNormalized,
    searchQuery,
    keywords: tokenize(searchQuery),
    isFollowUp,
  };
}
