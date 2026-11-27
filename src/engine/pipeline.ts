import { ADAPTERS } from '../adapters';
import { RateLimitError, TimeoutError } from '../adapters/http';
import { SOURCE_CATALOG } from '../adapters/registry';
import { getCachedPassages, setCachedPassages } from '../storage/db';
import type {
  AiProgressEvent,
  ChatMessage,
  RetrievedPassage,
  SourceFetchStatus,
  SourceId,
  SynthesisMode,
  UserSettings,
} from '../types/knowledge';
import {
  parseArxivXmlOffThread,
  rankPassagesOffThread,
  synthesizeAiOffThread,
} from '../workers/workerClient';
import { normalizeQuery } from './normalizer';
import { classifyAndRoute } from './router';
import {
  formatAiSynthesizedAnswer,
  synthesizeExtractiveAnswer,
} from './synthesizer';

export interface PipelineCallbacks {
  readonly onStageChange?: (stage: string) => void;
  readonly onAiProgress?: (event: AiProgressEvent) => void;
  readonly bypassCache?: boolean;
}

export interface PipelineResult {
  readonly assistantMessage: ChatMessage;
}

async function fetchFromSource(
  sourceId: SourceId,
  searchQuery: string,
  settings: UserSettings,
  bypassCache: boolean,
  signal?: AbortSignal,
): Promise<{ passages: readonly RetrievedPassage[]; status: SourceFetchStatus }> {
  const adapter = ADAPTERS[sourceId];
  const sourceName = SOURCE_CATALOG[sourceId].name;
  const startedAt = performance.now();

  try {
    if (!bypassCache) {
      const cached = await getCachedPassages(sourceId, searchQuery);
      if (cached !== null) {
        return {
          passages: cached,
          status: {
            sourceId,
            sourceName,
            status: cached.length > 0 ? 'cached' : 'empty',
            latencyMs: Math.round(performance.now() - startedAt),
            resultCount: cached.length,
          },
        };
      }
    }

    const passages = await adapter.search(searchQuery, {
      timeoutMs: settings.timeoutMs,
      signal,
      parseArxivXml: parseArxivXmlOffThread,
    });

    await setCachedPassages(sourceId, searchQuery, passages, settings.cacheTtlMs);

    return {
      passages,
      status: {
        sourceId,
        sourceName,
        status: passages.length > 0 ? 'success' : 'empty',
        latencyMs: Math.round(performance.now() - startedAt),
        resultCount: passages.length,
      },
    };
  } catch (error) {
    const latencyMs = Math.round(performance.now() - startedAt);

    if (error instanceof TimeoutError) {
      return {
        passages: [],
        status: {
          sourceId,
          sourceName,
          status: 'timeout',
          latencyMs,
          resultCount: 0,
          errorMessage: error.message,
        },
      };
    }

    if (error instanceof RateLimitError) {
      return {
        passages: [],
        status: {
          sourceId,
          sourceName,
          status: 'rate_limited',
          latencyMs,
          resultCount: 0,
          errorMessage: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        },
      };
    }

    return {
      passages: [],
      status: {
        sourceId,
        sourceName,
        status: 'error',
        latencyMs,
        resultCount: 0,
        errorMessage: error instanceof Error ? error.message : 'Request failed',
      },
    };
  }
}

export async function executeChatTurn(
  rawQuery: string,
  history: readonly ChatMessage[],
  settings: UserSettings,
  callbacks: PipelineCallbacks = {},
  signal?: AbortSignal,
): Promise<PipelineResult> {
  const normalized = normalizeQuery(rawQuery, history);
  const routing = classifyAndRoute(
    normalized.raw,
    settings.enabledSources,
    settings.routingMode,
  );

  if (routing.selectedSources.length === 0) {
    return {
      assistantMessage: {
        id: crypto.randomUUID(),
        role: 'assistant',
        createdAt: Date.now(),
        intent: routing.intent,
        modeUsed: 'extractive',
        content:
          'No knowledge sources are currently enabled. Enable at least one open-knowledge source in **Source Controls** to search.',
        citations: [],
        passages: [],
        sourceStatuses: [],
      },
    };
  }

  callbacks.onStageChange?.(
    `Querying ${routing.selectedSources.map((s) => SOURCE_CATALOG[s].name).join(', ')}…`,
  );

  const settled = await Promise.allSettled(
    routing.selectedSources.map((sourceId) =>
      fetchFromSource(
        sourceId,
        normalized.searchQuery,
        settings,
        Boolean(callbacks.bypassCache),
        signal,
      ),
    ),
  );

  const collectedPassages: RetrievedPassage[] = [];
  const statuses: SourceFetchStatus[] = [];

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      collectedPassages.push(...outcome.value.passages);
      statuses.push(outcome.value.status);
    }
  }

  // Adaptive fallback to Wikipedia if auto-routed sources returned nothing and Wikipedia is enabled
  if (
    collectedPassages.length === 0 &&
    settings.routingMode === 'auto' &&
    settings.enabledSources.includes('wikipedia') &&
    !routing.selectedSources.includes('wikipedia') &&
    !signal?.aborted
  ) {
    callbacks.onStageChange?.('Falling back to Wikipedia…');
    const fallbackRes = await fetchFromSource(
      'wikipedia',
      normalized.searchQuery,
      settings,
      Boolean(callbacks.bypassCache),
      signal,
    );
    collectedPassages.push(...fallbackRes.passages);
    statuses.push(fallbackRes.status);
  }

  callbacks.onStageChange?.('Ranking and deduplicating passages…');
  const rankedPassages = await rankPassagesOffThread(
    normalized.searchQuery,
    collectedPassages,
    10,
  );

  let modeUsed: SynthesisMode = settings.synthesisMode;
  let fallbackNotice: string | undefined;
  let finalAnswer: { content: string; citations: ReturnType<typeof synthesizeExtractiveAnswer>['citations'] };

  if (settings.synthesisMode === 'ai' && rankedPassages.length > 0) {
    callbacks.onStageChange?.('Running local in-browser AI synthesis…');
    try {
      const aiRes = await synthesizeAiOffThread(
        normalized.raw,
        rankedPassages,
        settings.aiModelId,
        callbacks.onAiProgress,
      );
      finalAnswer = formatAiSynthesizedAnswer(
        aiRes.text,
        rankedPassages,
        aiRes.device,
      );
    } catch (error) {
      modeUsed = 'extractive';
      const reason =
        error instanceof Error ? error.message : 'In-browser model execution unavailable';
      fallbackNotice = `In-Browser AI fallback: ${reason}. Showing Fast Extractive cited synthesis instead.`;
      finalAnswer = synthesizeExtractiveAnswer(
        normalized.raw,
        routing.intent,
        rankedPassages,
        statuses,
      );
    }
  } else {
    modeUsed = 'extractive';
    finalAnswer = synthesizeExtractiveAnswer(
      normalized.raw,
      routing.intent,
      rankedPassages,
      statuses,
    );
  }

  return {
    assistantMessage: {
      id: crypto.randomUUID(),
      role: 'assistant',
      createdAt: Date.now(),
      content: finalAnswer.content,
      intent: routing.intent,
      modeUsed,
      fallbackNotice,
      citations: finalAnswer.citations,
      passages: rankedPassages,
      sourceStatuses: statuses,
    },
  };
}
