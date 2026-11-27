import type {
  AiEnginePreference,
  AiProgressEvent,
  RetrievedPassage,
} from '../types/knowledge';
import type { StructuredAiOutput } from '../engine/structurer';

export type WorkerRequestPayload =
  | {
      readonly type: 'PARSE_ARXIV';
      readonly xml: string;
    }
  | {
      readonly type: 'RANK_PASSAGES';
      readonly query: string;
      readonly passages: readonly RetrievedPassage[];
      readonly maxResults?: number;
    }
  | {
      readonly type: 'SYNTHESIZE_AI';
      readonly query: string;
      readonly passages: readonly RetrievedPassage[];
      readonly engine: Exclude<AiEnginePreference, 'chrome'>;
      readonly modelId: string;
    };

export type WorkerRequest = WorkerRequestPayload & { readonly id: string };

export type WorkerResponse =
  | {
      readonly id: string;
      readonly type: 'PARSE_ARXIV_RESULT';
      readonly passages: RetrievedPassage[];
    }
  | {
      readonly id: string;
      readonly type: 'RANK_PASSAGES_RESULT';
      readonly passages: RetrievedPassage[];
    }
  | {
      readonly id: string;
      readonly type: 'AI_PROGRESS';
      readonly progress: AiProgressEvent;
    }
  | {
      readonly id: string;
      readonly type: 'SYNTHESIZE_AI_RESULT';
      readonly text: string;
      readonly deviceLabel: string;
      readonly structuredJson?: StructuredAiOutput;
    }
  | {
      readonly id: string;
      readonly type: 'ERROR';
      readonly error: string;
    };
