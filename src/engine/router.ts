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
    intent: 'definition',
    patterns: [
      /^(?:define|definition\s+of|meaning\s+of|synonyms?\s+(?:of|for)|etymology\s+of)\b/i,
      /\bwhat\s+does\s+["']?[a-z-]+["']?\s+mean\b/i,
      /\b(pronunciation|phonetic|thesaurus)\b/i,
    ],
    preferredSources: ['dictionary', 'wikipedia'],
    reason: 'Detected vocabulary definition or synonym lookup.',
  },
  {
    intent: 'developer',
    patterns: [
      /\b(javascript|typescript|python|rust|java|golang|react|vite|css|html|sql|docker|kubernetes|git|linux|bash|regex|api|async|promise|bug|exception|compiler|stack\s+overflow|algorithm|data\s+structure)\b/i,
      /\b(how\s+to\s+(?:code|implement|fix|debug|parse|sort|deploy|build))\b/i,
      /\b(error|typeerror|syntaxerror|http\s+429|cors)\b/i,
    ],
    preferredSources: ['stackexchange', 'wikipedia', 'openalex'],
    reason: 'Detected programming, tooling, or technical Q&A terms.',
  },
  {
    intent: 'academic',
    patterns: [
      /\b(paper|papers|research|study|studies|journal|citation|citations|preprint|arxiv|openalex|doi|peer[\s-]reviewed|literature\s+review|abstract|theorem|neural\s+network|transformer|quantum\s+computing)\b/i,
    ],
    preferredSources: ['openalex', 'arxiv', 'wikipedia'],
    reason: 'Detected scholarly research, paper, or preprint keywords.',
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
    preferredSources: ['wikisource', 'wikipedia', 'wikidata'],
    reason: 'Detected historical document, speech, or primary-text request.',
  },
  {
    intent: 'entity',
    patterns: [
      /\b(population|capital\s+of|born|birthplace|died|founded|inception|gdp|area\s+of|currency\s+of|official\s+language|headquarters|wikidata|who\s+founded)\b/i,
    ],
    preferredSources: ['wikidata', 'wikipedia'],
    reason: 'Detected structured entity fact lookup.',
  },
];

const GENERAL_PRIORITY: readonly SourceId[] = [
  'wikipedia',
  'wikidata',
  'openalex',
  'stackexchange',
  'wikivoyage',
  'wikisource',
  'arxiv',
  'dictionary',
  'openmeteo',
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

  // Smart auto-route: pick top 1-3 relevant enabled sources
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

  // Fallback if user disabled all preferred sources for this intent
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
