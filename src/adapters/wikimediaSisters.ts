import { createMediaWikiAdapter } from './mediawiki';

function cleanQuoteQuery(raw: string): string {
  return raw
    .replace(/\b(famous\s+)?(quotes?|sayings?|proverbs?)\s+(by|from|about|of)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || raw;
}

function cleanLexicalQuery(raw: string): string {
  return raw
    .replace(
      /^(?:please\s+)?(?:define|etymology\s+of|definition\s+of|meaning\s+of|origin\s+of\s+(?:the\s+)?word)\s+/i,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim() || raw;
}

export const wiktionaryAdapter = createMediaWikiAdapter({
  sourceId: 'wiktionary',
  apiEndpoint: 'https://en.wiktionary.org/w/api.php',
  pageBaseUrl: 'https://en.wiktionary.org',
  limit: 3,
  exchars: 640,
  fallbackToListSearch: true,
  transformQuery: cleanLexicalQuery,
});

export const wikiquoteAdapter = createMediaWikiAdapter({
  sourceId: 'wikiquote',
  apiEndpoint: 'https://en.wikiquote.org/w/api.php',
  pageBaseUrl: 'https://en.wikiquote.org',
  limit: 3,
  exchars: 660,
  fallbackToListSearch: true,
  transformQuery: cleanQuoteQuery,
});

export const wikibooksAdapter = createMediaWikiAdapter({
  sourceId: 'wikibooks',
  apiEndpoint: 'https://en.wikibooks.org/w/api.php',
  pageBaseUrl: 'https://en.wikibooks.org',
  limit: 3,
  exchars: 660,
  fallbackToListSearch: true,
});

export const wikinewsAdapter = createMediaWikiAdapter({
  sourceId: 'wikinews',
  apiEndpoint: 'https://en.wikinews.org/w/api.php',
  pageBaseUrl: 'https://en.wikinews.org',
  limit: 3,
  exchars: 640,
  fallbackToListSearch: true,
});
