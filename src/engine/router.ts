import type { IntentType, RoutingDecision, RoutingMode, SourceId } from '../types/knowledge';

interface IntentRule {
  readonly intent: IntentType;
  readonly patterns: readonly RegExp[];
  readonly preferredSources: readonly SourceId[];
  readonly reason: string;
}

const INTENT_RULES: readonly IntentRule[] = [
  {
    intent: 'weather',
    patterns: [
      /\b(weather|forecast|temperature|rain|raining|sunny|humidity|wind|climate\s+in|snow|storm)\b/i,
      /\b(how\s+hot|how\s+cold)\b/i,
    ],
    preferredSources: ['openmeteo', 'wikipedia'],
    reason: 'Detected meteorological or forecast keywords.',
  },
  {
    intent: 'economics',
    patterns: [
      /\b(gdp|per\s+capita|inflation|unemployment|cpi|life\s+expectancy|literacy\s+rate|renewable\s+energy|world\s+bank|economic\s+growth|population\s+of)\b/i,
    ],
    preferredSources: ['worldbank', 'wikidata', 'wikipedia'],
    reason: 'Detected macroeconomic, demographic, or country indicator query.',
  },
  {
    intent: 'definition',
    patterns: [
      /^(?:define|definition\s+of|meaning\s+of|synonyms?\s+(?:of|for)|etymology\s+of|origin\s+of\s+(?:the\s+)?word)\b/i,
      /\bwhat\s+does\s+["']?[a-z-]+["']?\s+mean\b/i,
      /\b(pronunciation|phonetic|thesaurus|etymology)\b/i,
    ],
    preferredSources: ['dictionary', 'wiktionary', 'wikipedia'],
    reason: 'Detected vocabulary definition, synonym, or etymology lookup.',
  },
  {
    intent: 'quotes',
    patterns: [
      /\b(quote|quotes|famous\s+saying|proverb|aphorism|wikiquote)\b/i,
    ],
    preferredSources: ['wikiquote', 'wikisource', 'wikipedia'],
    reason: 'Detected quotation or attribution request.',
  },
  {
    intent: 'books',
    patterns: [
      /\b(book|books|novel|novels|author|isbn|gutenberg|ebook|ebooks|open\s+library|textbook|manual|reading\s+list)\b/i,
    ],
    preferredSources: ['openlibrary', 'gutendex', 'wikibooks', 'wikipedia'],
    reason: 'Detected book, literature, or textbook query.',
  },
  {
    intent: 'news',
    patterns: [
      /\b(nasa|spacex|rocket|launch|spaceflight|mars\s+rover|james\s+webb|artemis|satellite|starship|latest\s+news|breaking\s+news|wikinews)\b/i,
    ],
    preferredSources: ['spaceflight', 'wikinews', 'hackernews', 'wikipedia'],
    reason: 'Detected spaceflight, current events, or news keywords.',
  },
  {
    intent: 'developer',
    patterns: [
      /\b(javascript|typescript|python|rust|java|golang|react|vite|css|html|sql|docker|kubernetes|git|linux|bash|regex|api|async|promise|bug|exception|compiler|stack\s+overflow|hacker\s+news|algorithm|data\s+structure)\b/i,
      /\b(how\s+to\s+(?:code|implement|fix|debug|parse|sort|deploy|build))\b/i,
      /\b(error|typeerror|syntaxerror|http\s+429|cors)\b/i,
    ],
    preferredSources: ['stackexchange', 'hackernews', 'wikibooks', 'wikipedia'],
    reason: 'Detected programming, engineering discussion, or technical Q&A terms.',
  },
  {
    intent: 'academic',
    patterns: [
      /\b(paper|papers|research|study|studies|journal|citation|citations|preprint|arxiv|openalex|crossref|doi|peer[\s-]reviewed|literature\s+review|abstract|theorem|neural\s+network|transformer|quantum\s+computing)\b/i,
    ],
    preferredSources: ['openalex', 'crossref', 'arxiv', 'wikipedia'],
    reason: 'Detected scholarly research, DOI, paper, or preprint keywords.',
  },
  {
    intent: 'travel',
    patterns: [
      /\b(travel|visit|visiting|itinerary|things\s+to\s+do|tourist|attractions|airport|transit|hostel|hotel|backpacking|wikivoyage|guide\s+to)\b/i,
    ],
    preferredSources: ['wikivoyage', 'wikipedia', 'openmeteo'],
    reason: 'Detected travel destination or transit planning intent.',
  },
  {
    intent: 'primary_text',
    patterns: [
      /\b(speech|transcript|full\s+text|primary\s+source|constitution|declaration|treaty|poem|sonnet|manifesto|gettysburg|magna\s+carta|wikisource|historical\s+document)\b/i,
    ],
    preferredSources: ['wikisource', 'wikiquote', 'wikipedia', 'wikidata'],
    reason: 'Detected historical document, speech, or primary-text request.',
  },
  {
    intent: 'entity',
    patterns: [
      /\b(capital\s+of|born|birthplace|died|founded|inception|area\s+of|currency\s+of|official\s+language|headquarters|wikidata|who\s+founded)\b/i,
    ],
    preferredSources: ['wikidata', 'wikipedia', 'worldbank'],
    reason: 'Detected structured entity fact lookup.',
  },
];

const GENERAL_PRIORITY: readonly SourceId[] = [
  'wikipedia',
  'wikidata',
  'openalex',
  'crossref',
  'stackexchange',
  'hackernews',
  'openlibrary',
  'gutendex',
  'wikivoyage',
  'wikisource',
  'wiktionary',
  'wikiquote',
  'wikibooks',
  'wikinews',
  'arxiv',
  'dictionary',
  'openmeteo',
  'worldbank',
  'spaceflight',
];

export function classifyAndRoute(
  rawQuery: string,
  enabledSources: readonly SourceId[],
  routingMode: RoutingMode,
): RoutingDecision {
  const activeSet = new Set(enabledSources);
  if (activeSet.size === 0) {
    return {
      intent: 'general',
      confidence: 0,
      reason: 'No knowledge sources are currently enabled.',
      selectedSources: [],
    };
  }

  let matchedRule: IntentRule | undefined;
  let matchHits = 0;

  for (const rule of INTENT_RULES) {
    let hits = 0;
    for (const pattern of rule.patterns) {
      if (pattern.test(rawQuery)) {
        hits += 1;
      }
    }
    if (hits > matchHits) {
      matchHits = hits;
      matchedRule = rule;
    }
  }

  const intent: IntentType = matchedRule?.intent ?? 'general';
  const confidence = matchedRule ? Math.min(0.95, 0.7 + matchHits * 0.12) : 0.6;
  const reason =
    matchedRule?.reason ?? 'General knowledge query routed to encyclopedic and factual sources.';

  if (routingMode === 'all_enabled') {
    const orderedAll = [
      ...(matchedRule?.preferredSources ?? []),
      ...GENERAL_PRIORITY,
    ].filter((id, idx, arr) => activeSet.has(id) && arr.indexOf(id) === idx);

    return {
      intent,
      confidence,
      reason: `${reason} (Querying all ${orderedAll.length} enabled sources.)`,
      selectedSources: orderedAll,
    };
  }

  const candidates = matchedRule
    ? [...matchedRule.preferredSources, 'wikipedia' as SourceId]
    : GENERAL_PRIORITY;

  const selected: SourceId[] = [];
  for (const id of candidates) {
    if (activeSet.has(id) && !selected.includes(id)) {
      selected.push(id);
      if (selected.length >= 3) break;
    }
  }

  if (selected.length === 0) {
    for (const id of GENERAL_PRIORITY) {
      if (activeSet.has(id)) {
        selected.push(id);
        if (selected.length >= 3) break;
      }
    }
  }

  return {
    intent,
    confidence,
    reason,
    selectedSources: selected,
  };
}
