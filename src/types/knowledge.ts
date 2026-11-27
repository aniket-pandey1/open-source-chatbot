export type SourceId =
  | 'wikipedia'
  | 'wikidata'
  | 'wikivoyage'
  | 'wikisource'
  | 'wiktionary'
  | 'wikiquote'
  | 'wikibooks'
  | 'wikinews'
  | 'openalex'
  | 'crossref'
  | 'arxiv'
  | 'openlibrary'
  | 'gutendex'
  | 'stackexchange'
  | 'hackernews'
  | 'dictionary'
  | 'openmeteo'
  | 'worldbank'
  | 'spaceflight';

export type IntentType =
  | 'general'
  | 'entity'
  | 'travel'
  | 'primary_text'
  | 'academic'
  | 'developer'
  | 'definition'
  | 'weather'
  | 'books'
  | 'news'
  | 'economics'
  | 'quotes';

export type SynthesisMode = 'extractive' | 'ai';

export type AiEnginePreference = 'auto' | 'chrome' | 'webllm' | 'transformers';

export type RoutingMode = 'auto' | 'all_enabled';

export type ThemePreference = 'system' | 'light' | 'dark';

export type SourceCategory =
  | 'encyclopedia'
  | 'reference'
  | 'academic'
  | 'books'
  | 'developer'
  | 'news'
  | 'live_data';

export interface SourceMetadata {
  readonly id: SourceId;
  readonly name: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly license: string;
  readonly licenseUrl: string;
  readonly homepageUrl: string;
  readonly category: SourceCategory;
}

export interface RetrievedPassage {
  readonly id: string;
  readonly sourceId: SourceId;
  readonly sourceName: string;
  readonly title: string;
  readonly snippet: string;
  readonly url: string;
  readonly license: string;
  readonly publishedAt?: string;
  readonly metadata?: Readonly<Record<string, string | number>>;
  readonly score?: number;
}

export type SourceOutcomeStatus =
  | 'success'
  | 'cached'
  | 'empty'
  | 'timeout'
  | 'rate_limited'
  | 'error';

export interface SourceFetchStatus {
  readonly sourceId: SourceId;
  readonly sourceName: string;
  readonly status: SourceOutcomeStatus;
  readonly latencyMs: number;
  readonly resultCount: number;
  readonly errorMessage?: string;
  readonly retryAfterSeconds?: number;
}

export interface Citation {
  readonly index: number;
  readonly passageId: string;
  readonly sourceId: SourceId;
  readonly sourceName: string;
  readonly title: string;
  readonly url: string;
  readonly license: string;
}

export interface ChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly createdAt: number;
  readonly intent?: IntentType;
  readonly modeUsed?: SynthesisMode;
  readonly fallbackNotice?: string;
  readonly citations?: readonly Citation[];
  readonly passages?: readonly RetrievedPassage[];
  readonly sourceStatuses?: readonly SourceFetchStatus[];
}

export interface ChatThread {
  readonly id: string;
  readonly title: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly messages: readonly ChatMessage[];
}

export interface UserSettings {
  readonly enabledSources: readonly SourceId[];
  readonly routingMode: RoutingMode;
  readonly synthesisMode: SynthesisMode;
  readonly aiEngine: AiEnginePreference;
  readonly aiModelId: string;
  readonly timeoutMs: number;
  readonly cacheTtlMs: number;
  readonly theme: ThemePreference;
}

export interface RoutingDecision {
  readonly intent: IntentType;
  readonly confidence: number;
  readonly reason: string;
  readonly selectedSources: readonly SourceId[];
}

export interface NormalizedQuery {
  readonly raw: string;
  readonly normalized: string;
  readonly searchQuery: string;
  readonly keywords: readonly string[];
  readonly isFollowUp: boolean;
}

export interface AiProgressEvent {
  readonly status: string;
  readonly file?: string;
  readonly progress?: number;
}
