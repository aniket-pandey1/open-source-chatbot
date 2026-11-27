import { parseArxivAtomXml } from '../engine/arxivParser';
import { rankAndDeduplicatePassages } from '../engine/bm25';
import type { StructuredAiOutput } from '../engine/structurer';
import type {
  AiEnginePreference,
  AiProgressEvent,
  RetrievedPassage,
} from '../types/knowledge';
import type {
  WorkerRequest,
  WorkerRequestPayload,
  WorkerResponse,
} from './messages';

interface PendingTask {
  readonly resolve: (value: WorkerResponse) => void;
  readonly reject: (reason: Error) => void;
  readonly onProgress?: (progress: AiProgressEvent) => void;
}

let workerInstance: Worker | null = null;
const pendingTasks = new Map<string, PendingTask>();

function createTaskId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') {
    return null;
  }
  if (!workerInstance) {
    workerInstance = new Worker(new URL('./compute.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerInstance.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      const pending = pendingTasks.get(msg.id);
      if (!pending) return;

      if (msg.type === 'AI_PROGRESS') {
        pending.onProgress?.(msg.progress);
        return;
      }

      pendingTasks.delete(msg.id);
      if (msg.type === 'ERROR') {
        pending.reject(new Error(msg.error));
      } else {
        pending.resolve(msg);
      }
    };
    workerInstance.onerror = (err) => {
      const message = err.message || 'Background compute worker encountered an error';
      for (const [id, pending] of pendingTasks.entries()) {
        pendingTasks.delete(id);
        pending.reject(new Error(message));
      }
      workerInstance = null;
    };
  }
  return workerInstance;
}

function dispatchToWorker(
  payload: WorkerRequestPayload,
  onProgress?: (progress: AiProgressEvent) => void,
): Promise<WorkerResponse> {
  const worker = getWorker();
  if (!worker) {
    return Promise.reject(new Error('Web Workers are not available in this environment.'));
  }

  const id = createTaskId();
  const request = { ...payload, id } as WorkerRequest;

  return new Promise<WorkerResponse>((resolve, reject) => {
    pendingTasks.set(id, { resolve, reject, onProgress });
    worker.postMessage(request);
  });
}

export async function parseArxivXmlOffThread(xml: string): Promise<RetrievedPassage[]> {
  if (typeof Worker === 'undefined') {
    return parseArxivAtomXml(xml);
  }
  try {
    const res = await dispatchToWorker({ type: 'PARSE_ARXIV', xml });
    if (res.type === 'PARSE_ARXIV_RESULT') {
      return res.passages;
    }
  } catch {
    // Synchronous fallback if worker fails to initialize
  }
  return parseArxivAtomXml(xml);
}

export async function rankPassagesOffThread(
  query: string,
  passages: readonly RetrievedPassage[],
  maxResults = 12,
): Promise<RetrievedPassage[]> {
  if (typeof Worker === 'undefined') {
    return rankAndDeduplicatePassages(query, passages, { maxResults });
  }
  try {
    const res = await dispatchToWorker({
      type: 'RANK_PASSAGES',
      query,
      passages,
      maxResults,
    });
    if (res.type === 'RANK_PASSAGES_RESULT') {
      return res.passages;
    }
  } catch {
    // Synchronous fallback if worker fails
  }
  return rankAndDeduplicatePassages(query, passages, { maxResults });
}

export async function synthesizeAiOffThread(
  query: string,
  passages: readonly RetrievedPassage[],
  engine: Exclude<AiEnginePreference, 'chrome'>,
  modelId: string,
  onProgress?: (progress: AiProgressEvent) => void,
): Promise<{
  text: string;
  deviceLabel: string;
  structuredJson?: StructuredAiOutput;
}> {
  const res = await dispatchToWorker(
    {
      type: 'SYNTHESIZE_AI',
      query,
      passages,
      engine,
      modelId,
    },
    onProgress,
  );
  if (res.type === 'SYNTHESIZE_AI_RESULT') {
    return {
      text: res.text,
      deviceLabel: res.deviceLabel,
      structuredJson: res.structuredJson,
    };
  }
  throw new Error('Unexpected response from AI synthesis worker.');
}

export async function detectWebGpuSupport(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & {
      gpu?: { requestAdapter?: () => Promise<unknown | null> };
    };
    if (!nav?.gpu?.requestAdapter) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}
