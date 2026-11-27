import type { IntentType, RetrievedPassage } from '../types/knowledge';
import { normalizeQuery } from './normalizer';

/**
 * Generates concise, contextual follow-up prompt chips based on the
 * current query, detected intent, and retrieved source titles.
 */
export function buildFollowUpSuggestions(
  rawQuery: string,
  intent: IntentType | undefined,
  passages: readonly RetrievedPassage[],
): string[] {
  const topic = normalizeQuery(rawQuery).normalized || rawQuery.trim();
  const shortTopic = topic.length > 40 ? `${topic.slice(0, 39).trimEnd()}…` : topic;
  const suggestions: string[] = [];

  if (intent === 'general' || intent === 'entity') {
    suggestions.push(`Research papers on ${shortTopic}`);
    suggestions.push(`Books about ${shortTopic}`);
  } else if (intent === 'academic') {
    suggestions.push(`Explain ${shortTopic} in simple terms`);
    suggestions.push(`Books and textbooks on ${shortTopic}`);
  } else if (intent === 'books') {
    suggestions.push(`Summary and background on ${shortTopic}`);
    suggestions.push(`Quotes related to ${shortTopic}`);
  } else if (intent === 'economics') {
    suggestions.push(`Population and inflation trends for ${shortTopic}`);
    suggestions.push(`History and overview of ${shortTopic}`);
  } else if (intent === 'news') {
    suggestions.push(`Technical background behind ${shortTopic}`);
  } else if (intent === 'quotes') {
    suggestions.push(`Biography and primary texts of ${shortTopic}`);
  } else if (intent === 'developer') {
    suggestions.push(`Common pitfalls and best practices for ${shortTopic}`);
    suggestions.push(`Explain the architecture behind ${shortTopic}`);
  } else if (intent === 'definition') {
    suggestions.push(`Etymology and origin of ${shortTopic}`);
  } else if (intent === 'travel') {
    const cleanPlace = shortTopic.replace(/\b(travel|guide|attractions|transit)\b/gi, '').trim();
    if (cleanPlace) {
      suggestions.push(`What is the weather forecast in ${cleanPlace} today?`);
      suggestions.push(`GDP and population of ${cleanPlace}`);
    }
  } else if (intent === 'weather') {
    const cleanPlace = shortTopic.replace(/\b(weather|forecast|today|tomorrow|temperature|in|for)\b/gi, '').trim();
    if (cleanPlace) {
      suggestions.push(`Travel guide to ${cleanPlace}`);
    }
  }

  const secondary = passages.find(
    (p, idx) =>
      idx > 0 &&
      p.title.length > 3 &&
      p.title.length <= 44 &&
      p.title.toLowerCase() !== topic.toLowerCase(),
  );
  if (secondary) {
    suggestions.push(`Tell me about ${secondary.title}`);
  }

  return Array.from(new Set(suggestions)).slice(0, 3);
}
